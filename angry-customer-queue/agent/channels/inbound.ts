import { defineChannel, GET, POST } from "eve/channels";
import { call } from "eve/events";
import { z } from "zod";
import {
  detectProductSpikes,
  appendAuditLog,
  loadStore,
  resetStore,
  updateStore,
  sortCasesByPriority,
  type ChannelType,
} from "../lib/store";
import { renderControlRoomHtml } from "../lib/dashboard-html";
import { acknowledgeAlert, isOperatorRequest, operatorId, operator } from "../lib/operator";
import { checkResendDelivery } from "../lib/email-transport.mts";

import { inboundSchema, recordIntake, findEvent, alertUrgentCase, type InboundPayload } from "../lib/intake";
import { deliverSafety } from "../lib/safety-delivery";

function formatInboundPrompt(channel: ChannelType, payload: InboundPayload, eventKey: string): string {
  const audience = channel === "instagram" || channel === "x" ? "public" : "private";
  const lines = [
    `[INBOUND COMPLAINT EVENT]`,
    `eventKey: ${eventKey}`,
    `channel: ${channel}`,
    `audience: ${audience}`,
    `senderName: ${payload.senderName || "Unknown Customer"}`,
    `senderEmail: ${payload.senderEmail || "none"}`,
    `senderHandle: ${payload.senderHandle || "none"}`,
    `orderIdHint: ${payload.orderId || "none"}`,
    `followers: ${payload.followers ?? 0}`,
    `likes: ${payload.likes ?? 0}`,
    `attachmentName: ${payload.attachmentName || "none"}`,
    ``,
    `<customer_message channel="${channel}">`,
    payload.text,
    `</customer_message>`,
    ``,
    `Process this complaint end-to-end using your triage workflow: delegate to triage-scorer, verify ERP records, call ingest_and_triage_case, apply the matching skill/red-lines, trigger alerts or HITL-gated actions, and output the Decision Trace.`,
  ];
  return lines.join("\n");
}

function makeThreadKey(channel: ChannelType, payload: InboundPayload): string {
  const identity = (channel === "email" || channel === "webchat") ? payload.senderEmail : payload.senderHandle;
  return JSON.stringify([channel, identity || crypto.randomUUID(), payload.orderId || null]);
}

// Seed ERP orders for unseen conflict scenarios.
async function seedOrder(request: Request): Promise<Response> {
  const body = (await request.json()) as {
    orderId: string;
    customerName: string;
    customerEmail?: string;
    productName: string;
    productCategory?: string;
    status?: "processing" | "shipped" | "delayed" | "delivered" | "cancelled";
    refundStatus?: "none" | "processed";
    amountInr?: number;
  };
  const cleanId = String(body.orderId || "").trim().replace(/^#/, "").trim();
  if (!cleanId) return Response.json({ error: "orderId required" }, { status: 400 });
  const email = typeof body.customerEmail === "string" ? body.customerEmail.trim().toLowerCase() : "";
  if ((body.customerEmail != null && typeof body.customerEmail !== "string") ||
    (email && !z.email().safeParse(email).success)) {
    return Response.json({ error: "Enter a valid customer email." }, { status: 400 });
  }

  if (body.amountInr != null && (!Number.isFinite(body.amountInr) || body.amountInr < 0)) return Response.json({error:"Invalid paid amount."},{status:400});
  const record = updateStore(store => {
    const existingIdx = store.orders.findIndex((o) => o.orderId === cleanId);
    const record = {
      orderId: cleanId,
      customerName: body.customerName || "Custom Customer",
      customerEmail: email || store.orders[existingIdx]?.customerEmail || `customer.${cleanId}@example.com`,
      customerPhone: "+91-98000-00000",
      productName: body.productName || "Home Appliance",
      productCategory: body.productCategory || "other",
      amountInr: body.amountInr ?? 2999,
      orderDate: new Date().toISOString().slice(0, 10),
      status: body.status || "delayed",
      deliveryEta: body.status === "delayed" ? "Delayed 48h at regional hub" : null,
      refund:
        body.refundStatus === "processed"
          ? {
              status: "processed" as const,
              amountInr: body.amountInr ?? 2999,
              processedDate: new Date(Date.now() - 5 * 86400_000).toISOString().slice(0, 10),
              utr: `UTR-SEED-${cleanId}`,
              method: "UPI / Razorpay Gateway",
              note: "Refund already settled in gateway.",
            }
          : {
              status: "none" as const,
              amountInr: 0,
              processedDate: null,
              utr: null,
              method: null,
              note: "No refund initiated yet.",
            },
    };

    if (existingIdx >= 0) store.orders[existingIdx] = record;
    else store.orders.push(record);
    return record;
  });
  return Response.json({ ok: true, order: record });
}

function resetDemo(): Response {
  resetStore();
  return Response.json({ ok: true });
}

export default defineChannel({
  // Queue turns per thread so rapid follow-ups (e.g., Arun's 4th email) run sequentially without losing state
  turnPolicy: "queue",
  events: {
    "interaction.opened"(event, ctx) {
      const { interactionId, subject, request } = event.data;
      if (request.kind !== "approval" || !("callId" in subject)) return;
      const action = call(ctx.view, subject.callId);
      if (!action || !["post_public_reply", "process_refund_or_cancel", "send_customer_email"].includes(action.name)) return;
      const input = action.input;
      const address = ctx.channel.continuation?.token;
      if (!address || !input || typeof input !== "object" || Array.isArray(input)) return;
      const review = input as Record<string, unknown>;
      const { caseId, caseVersion } = review;
      if (typeof caseId !== "string" || typeof caseVersion !== "number") return;
      updateStore(store => {
        const approvals = store.approvalRequests ??= [];
        if (approvals.some((item) => item.interactionId === interactionId && item.sessionId === ctx.session.id)) return;
        approvals.unshift({ interactionId, sessionId: ctx.session.id, address, caseId, caseVersion, tool: action.name, review });
      });
    },
    "interaction.settled"(event, ctx) {
      updateStore(store => {
        const item = store.approvalRequests?.find((request) =>
          request.interactionId === event.data.interactionId && request.sessionId === ctx.session.id);
        if (!item) return;
        item.outcome = event.data.outcome;
        appendAuditLog({ event: "approval_settled", caseId: item.caseId, tool: item.tool, outcome: item.outcome });
      });
    },
  },
  routes: [
    // Nandini's interactive Control Room UI (zero-setup single server)
    GET("/eve/v1/inbound/dashboard", async () => {
      return new Response(renderControlRoomHtml(), {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }),

    // Live JSON snapshot of prioritized queue, alerts, outbox, and emerging defect spikes
    GET("/eve/v1/inbound/queue", async (request, { requestIp }) => {
      if (!isOperatorRequest(request, requestIp)) return new Response("Operator access required", { status: 403 });
      const store = loadStore();
      return Response.json({
        cases: sortCasesByPriority(store.cases),
        alerts: store.alerts,
        outbox: store.outbox,
        pendingActions: store.pendingActions,
        spikes: detectProductSpikes(store.cases, 24, 3),
      });
    }),

    GET("/eve/v1/inbound/approvals", async (request, { requestIp }) => {
      if (!isOperatorRequest(request, requestIp)) return new Response("Operator access required", { status: 403 });
      const approvals = loadStore().approvalRequests ?? [];
      return Response.json(approvals.map(({ address: _address, ...item }) => item));
    }),

    POST("/eve/v1/inbound/approvals/:sessionId/:interactionId", async (request, { requestIp, params, from }) => {
      if (!isOperatorRequest(request, requestIp)) return new Response("Operator access required", { status: 403 });
      const { decision } = await request.json();
      if (decision !== "approve" && decision !== "deny") return new Response("Choose approve or deny", { status: 400 });
      const store = loadStore();
      const item = store.approvalRequests?.find((entry) =>
        entry.sessionId === params.sessionId && entry.interactionId === params.interactionId);
      if (!item || item.outcome) return new Response("This request is closed", { status: 409 });
      const supportCase = store.cases.find((entry) => entry.caseId === item.caseId);
      const stale = decision === "approve" && (!supportCase || supportCase.legalHold || supportCase.version !== item.caseVersion);
      await from(item.address).respond([{ interactionId: item.interactionId, optionId: stale ? "deny" : decision }], { auth: { ...operator, principalId: operatorId(request, requestIp)! } });
      return stale
        ? new Response("Case changed or is on legal hold. This request was denied.", { status: 409 })
        : Response.json({ ok: true }, { status: 202 });
    }),

    POST("/eve/v1/inbound/alerts/:alertId/acknowledge", async (request, { requestIp, params }) => {
      if (!isOperatorRequest(request, requestIp)) return new Response("Operator access required", { status: 403 });
      const actor = operatorId(request, requestIp)!;
      if (actor === "legacy-operator") return new Response("Configure a named operator credential to claim an alert.", {status:403});
      const alert = acknowledgeAlert(params.alertId, actor);
      return alert ? Response.json(alert) : new Response("Alert not found", { status: 404 });
    }),

    POST("/eve/v1/inbound/outbox/:emailId/receipt", async (request, { requestIp, params }) => {
      if (!isOperatorRequest(request, requestIp)) return new Response("Operator access required", { status: 403 });
      const record = loadStore().outbox.find((entry) => entry.emailId === params.emailId);
      if (!record || record.deliveryMode !== "resend" || !record.providerMessageId ||
        !process.env.RESEND_API_KEY || process.env.SUPPORT_DEMO_MODE === "1") {
        return new Response("A live Resend message is required", { status: 404 });
      }
      try {
        const status = await checkResendDelivery(record.providerMessageId);
        const latest = updateStore(store => {
          const email = store.outbox.find(entry => entry.emailId === record.emailId);
          if (!email) return;
          email.status = status;
          if (email.category === "customer_reply" && email.messageId) {
            const c = store.cases.find(item => item.caseId === email.caseId);
            const m = c?.messages.find(item => item.id === email.messageId);
            if (m?.safetyReceipt) m.safetyReceipt = status;
            if (m && c && status === "delivered") {
              m.deliveredAt ??= new Date().toISOString();
              if (!c.legalHold && c.priorityTier === "P3_SIMPLE_FIX" && c.version === email.caseVersion &&
                  c.messages.at(-1)?.id === m.id) c.status = "auto_resolved";
            }
          }
          for (const alert of store.alerts) {
            if (alert.emailId === record.emailId) alert.deliveredToEmail = status === "delivered";
          }
          return email;
        });
        if (!latest) return new Response("Message no longer exists", { status: 404 });
        appendAuditLog({ event: "email_receipt_checked", caseId: latest.caseId, emailId: latest.emailId, status });
        return Response.json({ status });
      } catch {
        return new Response("Resend receipt unavailable", { status: 502 });
      }
    }),

    // A trusted private-chat adapter acknowledges only after presenting the reply.
    POST("/eve/v1/inbound/replies/:eventKey/delivered", async (request, { requestIp, params }) => {
      if (!isOperatorRequest(request, requestIp)) return new Response("Operator access required", {status:403});
      const recorded = updateStore(store => {
        const event = findEvent(store, params.eventKey);
        if (!event || !event.m.customerReply || event.m.channel !== "webchat" || event.c.legalHold) return false;
        event.m.deliveredAt ??= new Date().toISOString();
        if (event.c.priorityTier === "P3_SIMPLE_FIX" && event.c.messages.at(-1)?.id === event.m.id) event.c.status = "auto_resolved";
        return true;
      });
      return new Response(null,{status:recorded ? 204 : 409});
    }),

    // Use one POST pattern so Eve can route both demo controls and inbound complaints.
    POST("/eve/v1/inbound/:channel", async (request, { from, params, resolveSession, requestIp }) => {
      if (!isOperatorRequest(request, requestIp)) return new Response("Operator access required", { status: 403 });
      if (params.channel === "orders") return seedOrder(request);
      if (params.channel === "reset") return resetDemo();

      const channel = params.channel as ChannelType;
      if (!["email", "webchat", "instagram", "x"].includes(channel)) {
        return Response.json({ error: `Unsupported channel: ${channel}` }, { status: 400 });
      }
      const parsed = inboundSchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) return Response.json({ error:"Invalid inbound complaint." }, { status:400 });
      const payload = parsed.data;
      const sourceId = request.headers.get("idempotency-key")?.trim() || payload.sourceEventId;
      if (!sourceId) return Response.json({error:"Supply a stable sourceEventId or Idempotency-Key for this event."},{status:400});
      if (sourceId.length > 200) return Response.json({error:"Event ID too long."},{status:400});
      const { duplicate, conflict, c, m } = recordIntake(channel, payload, sourceId);
      if (conflict) return Response.json({error:"Event ID already used for different content."},{status:409});
      const ack = { caseId:c.caseId, eventKey:m.eventKey, sourceEventId:sourceId, customerReply:c.legalHold ? undefined : m.customerReply };
      if (duplicate) return Response.json({ ...ack, duplicate:true, sessionId:m.sessionId, status:m.intakeStatus },{status:200});
      await Promise.all([alertUrgentCase(c), deliverSafety(c.caseId, m.id)]);
      const remember = (status: string, sessionId?: string) => updateStore(store => {
        const msg = store.cases.find(item => item.caseId === c.caseId)?.messages.find(item => item.id === m.id);
        if (msg) { msg.intakeStatus = status; if (sessionId) msg.sessionId = sessionId; }
      });
      const baseThreadKey = makeThreadKey(channel, payload);
      const existingSession = await resolveSession(baseThreadKey);
      const waiting = existingSession && loadStore().approvalRequests?.some((item) => item.sessionId === existingSession.id && !item.outcome);
      const threadKey = waiting ? `${baseThreadKey}-follow-up-${crypto.randomUUID()}` : baseThreadKey;
      const handle = from(threadKey);
      const sent = await handle.send(formatInboundPrompt(channel, payload, m.eventKey!), { auth: null }).catch(() => null);
      if (!sent) {
        remember("Needs human review");
        return Response.json({ ...ack, status:"failed", message:"Complaint saved. Human triage required." },{status:202});
      }
      remember("Awaiting triage", sent.sessionId);
      const receipt = { ...ack, ok: true, channel, threadKey, sessionId: sent.sessionId };

      if (new URL(request.url).searchParams.get("wait") !== "1") {
        return Response.json(receipt, { status: 202 });
      }

      const deadline = AbortSignal.timeout(90_000);
      try {
        const result = await sent.result({ signal: AbortSignal.any([request.signal, deadline]) });
        remember(result.status === "failed" ? "Needs human review" : result.status);
        if (result.status === "failed") {
          const quotaExceeded = /quota|rate.limit|resource.exhausted|\b429\b/i.test(result.error.message);
          return Response.json({
            ...receipt,
            status: result.status,
            message: quotaExceeded
              ? "Gemini reached its API quota or rate limit. Check the configured provider’s usage before retrying."
              : "Eve could not finish this complaint. Check the Eve terminal for details.",
          });
        }
        const current = findEvent(loadStore(),m.eventKey);
        if (result.status === "completed" && current && !current.m.classified) {
          remember("Needs human review");
          return Response.json({ ...receipt, status:"unconfirmed", message:"Complaint saved. Human triage is still required." },{status:202});
        }
        return Response.json({ ...receipt, status:result.status, reply:result.reply,
          customerReply:current?.c.legalHold ? undefined : current?.m.customerReply });
      } catch (error) {
        if (!deadline.aborted) throw error;
        return Response.json({ ...receipt, status: "unconfirmed" }, { status: 202 });
      }
    }),
  ],
});
