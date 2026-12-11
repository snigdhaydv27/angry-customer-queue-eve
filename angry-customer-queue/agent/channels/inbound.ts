import { defineChannel, GET, POST } from "eve/channels";
import {
  detectProductSpikes,
  loadStore,
  resetStore,
  saveStore,
  sortCasesByPriority,
  type ChannelType,
} from "../lib/store";
import { renderControlRoomHtml } from "../lib/dashboard-html";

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
  if (payload.orderId) return `order-${payload.orderId.replace(/^#/, "").trim()}`;
  if (payload.senderEmail) return `email-${payload.senderEmail.trim().toLowerCase()}`;
  if (payload.senderHandle) return `handle-${payload.senderHandle.trim().toLowerCase()}`;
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
  const store = loadStore();
  const cleanId = String(body.orderId || "").replace(/^#/, "").trim();
  if (!cleanId) return Response.json({ error: "orderId required" }, { status: 400 });

  const existingIdx = store.orders.findIndex((o) => o.orderId === cleanId);
  const record = {
    orderId: cleanId,
    customerName: body.customerName || "Custom Customer",
    customerEmail: body.customerEmail || `customer.${cleanId}@example.com`,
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

    // Use one POST pattern so Eve can route both demo controls and inbound complaints.
    POST("/eve/v1/inbound/:channel", async (request, { from, params }) => {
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

      const threadKey = makeThreadKey(channel, payload);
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
