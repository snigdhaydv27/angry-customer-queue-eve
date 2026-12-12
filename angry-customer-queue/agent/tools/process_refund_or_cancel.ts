import { currentAction } from "../lib/intake";
import { defineTool } from "eve/tools";
import { operatorApproval } from "../lib/operator";
import { z } from "zod";
import { appendAuditLog, updateStore } from "../lib/store";

export default defineTool({
  description:
    "Execute an order cancellation and/or refund after Human-in-the-Loop approval. Prevents duplicate refunds when ERP already shows a processed UTR unless explicitly flagged as bank-trace escalation, and blocks stale case versions.",
  approval: operatorApproval,
  inputSchema: z.object({
    caseId: z.string(),
    caseVersion: z.number().int().min(1),
    orderId: z.string(),
    actionType: z.enum(["cancel_and_refund", "refund_only", "initiate_bank_trace_for_processed_refund"]),
    amountInr: z.number().nonnegative(),
    justification: z.string(),
  }),
  async execute({ caseId, caseVersion, orderId, actionType, amountInr, justification }, ctx) {
    return updateStore((store) => {
      const cleanId = orderId.replace(/^#/, "").trim();
      const c = store.cases.find((item) => item.caseId === caseId);
      const order = store.orders.find((o) => o.orderId === cleanId);

      if (c?.legalHold) {
        return {
          executed: false,
          reason: "HARD BLOCK: Case is under LEGAL_HOLD. Financial actions require Legal Counsel.",
        };
      }
      if (!c || c.version !== caseVersion) {
        return {
          executed: false,
          reason: `STALE VERSION BLOCK: Action targeted v${caseVersion}, but Case ${caseId} is at version ${c?.version ?? "unknown"}.`,
        };
      }
      if (!order || c.orderId !== cleanId) {
        return {
          executed: false,
          reason: `Order #${cleanId} not found in D2C ERP. Verify marketplace invoice before refunding.`,
        };
      }

      if (
        actionType === "initiate_bank_trace_for_processed_refund" &&
        (order.refund?.status !== "processed" || amountInr !== order.refund.amountInr)
      ) {
        return { executed: false, reason: "Bank trace requires a matching processed refund." };
      }
      if (
        amountInr <= 0 ||
        amountInr > order.amountInr ||
        !Number.isSafeInteger(Math.round(amountInr * 100)) ||
        Math.round(amountInr * 100) / 100 !== amountInr
      ) {
        return { executed: false, reason: "Amount exceeds the paid amount or is invalid." };
      }
      const last = c.messages.at(-1);
      if (
        !currentAction(c, ctx) ||
        order.customerEmail.toLowerCase() !== c.customerEmail ||
        last?.verification?.orderId !== cleanId ||
        !/refund|cancel|bank_trace/.test(c.activeIntent) ||
        (actionType === "cancel_and_refund" &&
          (!/cancel/.test(c.activeIntent) || order.status === "delivered"))
      ) {
        return { executed: false, reason: "Current verified order and customer intent required." };
      }
      if (actionType !== "initiate_bank_trace_for_processed_refund" && order.refund?.status === "initiated") {
        return { executed: false, reason: "A refund is already pending for this order." };
      }
      if (actionType !== "initiate_bank_trace_for_processed_refund" && order.refund?.status === "processed") {
        return {
          executed: false,
          reason: `DUPLICATE REFUND BLOCKED: Order #${cleanId} already has a processed refund of ₹${order.refund.amountInr} on ${order.refund.processedDate} (UTR: ${order.refund.utr}). Use 'initiate_bank_trace_for_processed_refund' instead.`,
        };
      }

      if (actionType !== "initiate_bank_trace_for_processed_refund") {
        if (actionType === "cancel_and_refund") order.status = "cancelled";
        order.refund = {
          status: "initiated",
          amountInr,
          processedDate: new Date().toISOString().slice(0, 10),
          utr: `UTR-PEND-${Date.now().toString().slice(-6)}`,
          method: "Original Payment Method",
          note: `Approved via HITL for ${caseId}: ${justification}`,
        };
      }

      const actionId = `FIN-${Date.now()}`;
      store.pendingActions.unshift({
        actionId,
        caseId,
        caseVersion,
        type: "refund_or_cancel",
        channel: "email",
        target: order.customerEmail,
        draftContent: `${actionType} for Order #${cleanId} (₹${amountInr}): ${justification}`,
        amountInr,
        status: "approved",
        createdAt: new Date().toISOString(),
        decidedAt: new Date().toISOString(),
        decidedBy: "Human Approver (HITL)",
      });

      appendAuditLog({
        event: "financial_action_approved",
        actionId,
        caseId,
        orderId: cleanId,
        actionType,
        amountInr,
      });

      return {
        executed: false,
        status: "approved_demo",
        actionId,
        orderId: cleanId,
        actionType,
        amountInr,
        orderStatus: order.status,
        refundRecord: order.refund,
      };
    });
  },
});
