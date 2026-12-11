import { defineChannel, GET, POST } from "eve/channels";
import { call } from "eve/events";
import { z } from "zod";
import {
  detectProductSpikes,
  appendAuditLog,
  loadStore,
  resetStore,
  saveStore,
  sortCasesByPriority,
  type ChannelType,
} from "../lib/store";
import { renderControlRoomHtml } from "../lib/dashboard-html";
import { acknowledgeAlert, isOperatorRequest, operator } from "../lib/operator";
import { checkResendDelivery } from "../lib/email-transport.mts";

interface InboundPayload {
  senderName?: string;
  senderEmail?: string;
  senderHandle?: string;
  orderId?: string;
  followers?: number;
  likes?: number;
  attachmentName?: string;
  text: string;
}

function formatInboundPrompt(channel: ChannelType, payload: InboundPayload): string {
  const audience = channel === "instagram" || channel === "x" ? "public" : "private";
  const lines = [
    `[INBOUND COMPLAINT EVENT]`,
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
  if (payload.orderId) return `${channel}-order-${payload.orderId.replace(/^#/, "").trim()}`;
  if (payload.senderEmail) return `${channel}-email-${payload.senderEmail.trim().toLowerCase()}`;
  if (payload.senderHandle) return `${channel}-handle-${payload.senderHandle.trim().toLowerCase()}`;
  return `${channel}-${(payload.senderName || "anon").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}`;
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

  const store = loadStore();
  const existingIdx = store.orders.findIndex((o) => o.orderId === cleanId);
  const record = {
    orderId: cleanId,
    customerName: body.customerName || "Custom Customer",
    customerEmail: email || store.orders[existingIdx]?.customerEmail || `customer.${cleanId}@example.com`,
    customerPhone: "+91-98000-00000",
    productName: body.productName || "Home Appliance",
    productCategory: body.productCategory || "other",
    amountInr: Number(body.amountInr || 2999),
    orderDate: new Date().toISOString().slice(0, 10),
    status: body.status || "delayed",
    deliveryEta: body.status === "delayed" ? "Delayed 48h at regional hub" : null,
    refund:
      body.refundStatus === "processed"
        ? {
            status: "processed" as const,
            amountInr: Number(body.amountInr || 2999),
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
  saveStore(store);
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
      const store = loadStore();
      const approvals = store.approvalRequests ??= [];
      if (approvals.some((item) => item.interactionId === interactionId && item.sessionId === ctx.session.id)) return;
      approvals.unshift({ interactionId, sessionId: ctx.session.id, address, caseId, caseVersion, tool: action.name, review });
      saveStore(store);
    },
    "interaction.settled"(event, ctx) {
      const store = loadStore();
      const item = store.approvalRequests?.find((request) =>
        request.interactionId === event.data.interactionId && request.sessionId === ctx.session.id);
      if (!item) return;
      item.outcome = event.data.outcome;
      saveStore(store);
      appendAuditLog({ event: "approval_settled", caseId: item.caseId, tool: item.tool, outcome: item.outcome });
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
    GET("/eve/v1/inbound/queue", async () => {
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
      await from(item.address).respond([{ interactionId: item.interactionId, optionId: stale ? "deny" : decision }], { auth: operator });
      return stale
        ? new Response("Case changed or is on legal hold. This request was denied.", { status: 409 })
        : Response.json({ ok: true }, { status: 202 });
    }),

    POST("/eve/v1/inbound/alerts/:alertId/acknowledge", async (request, { requestIp, params }) => {
      if (!isOperatorRequest(request, requestIp)) return new Response("Operator access required", { status: 403 });
      const alert = acknowledgeAlert(params.alertId);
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
        const store = loadStore();
        const latest = store.outbox.find((entry) => entry.emailId === record.emailId);
        if (!latest) return new Response("Message no longer exists", { status: 404 });
        latest.status = status;
        for (const alert of store.alerts) {
          if (alert.emailId === record.emailId) alert.deliveredToEmail = status === "delivered";
        }
        saveStore(store);
        appendAuditLog({ event: "email_receipt_checked", caseId: latest.caseId, emailId: latest.emailId, status });
        return Response.json({ status });
      } catch {
        return new Response("Resend receipt unavailable", { status: 502 });
      }
    }),

    // Use one POST pattern so Eve can route both demo controls and inbound complaints.
    POST("/eve/v1/inbound/:channel", async (request, { from, params, resolveSession }) => {
      if (params.channel === "orders") return seedOrder(request);
      if (params.channel === "reset") return resetDemo();

      const channel = params.channel as ChannelType;
      if (!["email", "webchat", "instagram", "x"].includes(channel)) {
        return Response.json({ error: `Unsupported channel: ${channel}` }, { status: 400 });
      }
      const payload = (await request.json()) as InboundPayload;
      if (!payload?.text || !payload.text.trim()) {
        return Response.json({ error: "Field 'text' is required." }, { status: 400 });
      }

      const baseThreadKey = makeThreadKey(channel, payload);
      const existingSession = await resolveSession(baseThreadKey);
      const waiting = existingSession && loadStore().approvalRequests?.some((item) => item.sessionId === existingSession.id && !item.outcome);
      const threadKey = waiting ? `${baseThreadKey}-follow-up-${crypto.randomUUID()}` : baseThreadKey;
      const handle = from(threadKey);
      const sent = await handle.send(formatInboundPrompt(channel, payload), { auth: null });
      const receipt = { ok: true, channel, threadKey, sessionId: sent.sessionId };

      if (new URL(request.url).searchParams.get("wait") !== "1") {
        return Response.json(receipt, { status: 202 });
      }

      const deadline = AbortSignal.timeout(90_000);
      try {
        const result = await sent.result({ signal: AbortSignal.any([request.signal, deadline]) });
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
        return Response.json({ ...receipt, status: result.status, reply: result.reply });
      } catch (error) {
        if (!deadline.aborted) throw error;
        return Response.json({ ...receipt, status: "unconfirmed" }, { status: 202 });
      }
    }),
  ],
});
