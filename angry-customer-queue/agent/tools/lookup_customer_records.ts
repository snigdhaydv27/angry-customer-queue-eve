import { matchesBuyer, mismatchSummary, missingIdentity, unknownOrder } from "../lib/order-identity";
import { refundRequested } from "../lib/signals";
import { eventKeyFromTurn, findEvent } from "../lib/intake";
import { defineTool } from "eve/tools";
import { z } from "zod";
import { appendAuditLog, readStore, updateStore, type TriageTrace, type OrderRecord } from "../lib/store";
import { callStoreOps } from "../lib/store-ops-client";

export default defineTool({
  description:
    "Verify a customer's order, delivery status, assigned technician, and refund UTR settlement records against company ERP data. Returns VERIFIED_MATCH, CONFLICT_DETECTED, or NOT_FOUND.",
  inputSchema: z.object({
    orderId: z.string().nullable().optional().describe("Order ID without # (e.g. '88213')"),
    customerEmail: z.string().nullable().optional(),
    customerName: z.string().nullable().optional(),
    customerClaimAboutRefund: z
      .boolean()
      .optional()
      .describe("True if the customer claims they have NOT received a refund"),
  }),
  async execute({ orderId, customerEmail, customerClaimAboutRefund }, ctx) {
    const key = eventKeyFromTurn(ctx);
    const inbound = readStore((s) => findEvent(s, key), { tokens: ["event:" + key] });
    if (!key || !inbound)
      return { verificationStatus: "BLOCKED", summary: "Saved complaint required.", order: null };
    customerEmail = inbound?.m.audience === "private" ? inbound.m.senderEmail : undefined;
    if (inbound) {
      orderId = inbound.m.orderIdHint ?? inbound.c.orderId;
      customerClaimAboutRefund = refundRequested(inbound.m.text);
    }
    const cleanId = orderId?.replace(/^#/, "").trim();
    const email = customerEmail?.trim().toLowerCase();
    let order: OrderRecord | undefined;
    let mismatch = false;
    let source = "store_ops_mcp";
    function evidence(status: TriageTrace["recordVerification"], summary: string) {
      if (key)
        updateStore(
          (store) => {
            const event = findEvent(store, key);
            if (event)
              event.m.verification = {
                status,
                summary,
                recordVersion: order?.recordVersion,
                orderId: order?.orderId,
              };
          },
          { tokens: ["event:" + key] },
        );
      return { verificationStatus: status, summary, source, order: order ?? null };
    }
    if (!email) {
      source = "missing_customer_identity";
    } else {
      try {
        const result = await callStoreOps<OrderRecord | { found: false; identityMismatch?: boolean }>("mcp_get_order_and_refund", {
          orderId: cleanId,
          email,
        });
        if ("orderId" in result) {
          if ((!cleanId || result.orderId === cleanId) && matchesBuyer(result, email, inbound.m.senderName))
            order = result;
          else mismatch = true;
        } else mismatch = !!result.identityMismatch;
      } catch {
        return evidence("UNAVAILABLE", "ERP unavailable. A human must verify the record.");
      }
      appendAuditLog({ event: "erp_lookup", source, outcome: order ? "found" : "not_found" });
    }

    if (!order) return evidence("NOT_FOUND", !email ? missingIdentity : mismatch ? mismatchSummary : unknownOrder);
    if (customerClaimAboutRefund && order.refund?.status === "processed") {
      return evidence(
        "CONFLICT_DETECTED",
        `ERP records a processed refund of ₹${order.refund.amountInr} on ${order.refund.processedDate} (${order.refund.utr ?? "missing reference"}). Bank confirmation is required.`,
      );
    }
    return evidence("VERIFIED_MATCH", `Order #${order.orderId} (${order.productName}) is ${order.status}.`);
  },
});
