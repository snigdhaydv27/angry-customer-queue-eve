import { exportEnabled } from "../lib/bridge";
import { refundRequested, cancellationRequested } from "../lib/signals";
import { currentAction } from "../lib/intake";
import { defineTool } from "eve/tools";
import { operatorApproval, approver } from "../lib/operator";
import { z } from "zod";
import { appendAuditLog, updateStore } from "../lib/store";

export default defineTool({
  description:
    "Queue a cancellation/refund request after Human-in-the-Loop approval. Prevents duplicate refunds when ERP already shows a processed UTR unless explicitly flagged as bank-trace escalation, and blocks stale case versions.",
  approval: operatorApproval,
  inputSchema: z.object({
    caseId: z.string(),
    caseVersion: z.number().int().min(1),
    orderId: z.string(),
    actionType: z.enum([
      "cancel_only",
      "cancel_and_refund",
      "refund_only",
      "initiate_bank_trace_for_processed_refund",
    ]),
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
      const cancelOnly = actionType === "cancel_only";
      if (
        (cancelOnly ? amountInr !== 0 : amountInr <= 0) ||
        amountInr > order.amountInr ||
        !Number.isSafeInteger(Math.round(amountInr * 100)) ||
        Math.round(amountInr * 100) / 100 !== amountInr
      ) {
        return { executed: false, reason: "Amount exceeds the paid amount or is invalid." };
      }
      const last = c.messages.at(-1);
      if (
        !currentAction(c, ctx) ||
        (process.env.SUPPORT_DEMO_MODE === "0" &&
          (!order.recordVersion || order.recordVersion !== last?.verification?.recordVersion)) ||
        order.customerEmail.toLowerCase() !== c.customerEmail ||
        last?.verification?.orderId !== cleanId ||
        (!cancelOnly && !refundRequested(last.text)) ||
        ((cancelOnly || actionType === "cancel_and_refund") &&
          (!cancellationRequested(last.text) || order.status === "delivered" || order.status === "cancelled"))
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

      const decidedBy = approver(store, ctx);
      if (!decidedBy || decidedBy === c.owner)
        return { executed: false, reason: "Independent finance approval required." };
      // Demo approvals never mutate the evidence used by subsequent lookups.
      const financialKind =
        actionType === "initiate_bank_trace_for_processed_refund" ? "trace" : "order_change";
      if (
        store.pendingActions.some(
          (a) =>
            a.type === "refund_or_cancel" &&
            a.status === "approved" &&
            (a.orderId === cleanId || (!a.orderId && a.draftContent.includes("Order #" + cleanId + " ("))) &&
            (a.financialKind ?? "order_change") === financialKind,
        )
      )
        return { executed: false, reason: "An approved decision already exists for this order." };
      const actionId = `FIN-${crypto.randomUUID()}`;
      store.pendingActions.unshift({
        actionId,
        caseId,
        caseVersion,
        type: "refund_or_cancel",
        orderId: cleanId,
        recordVersion: order.recordVersion,
        financialKind,
        actionType,
        channel: last.channel,
        target: order.customerEmail,
        draftContent: `${actionType} for Order #${cleanId} (₹${amountInr}): ${justification}`,
        amountInr,
        external: exportEnabled() ? { state: "ready" } : undefined,
        status: "approved",
        createdAt: new Date().toISOString(),
        decidedAt: new Date().toISOString(),
        decidedBy,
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
        status: exportEnabled()
          ? "awaiting_finance_review"
          : process.env.SUPPORT_DEMO_MODE === "0"
            ? "approved_recorded"
            : "approved_demo",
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
