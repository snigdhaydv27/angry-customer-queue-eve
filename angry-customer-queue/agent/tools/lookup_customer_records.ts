import { defineTool } from "eve/tools";
import { z } from "zod";
import { appendAuditLog, loadStore, type OrderRecord } from "../lib/store";
import { callStoreOps } from "../lib/store-ops-client";

export default defineTool({
  description:
    "Verify a customer's order, delivery status, assigned technician, and refund UTR settlement records against company ERP data. Returns VERIFIED_MATCH, CONFLICT_DETECTED, or NOT_FOUND.",
  inputSchema: z.object({
    orderId: z.string().nullable().optional().describe("Numeric order ID without # (e.g. '88213')"),
    customerEmail: z.string().nullable().optional(),
    customerName: z.string().nullable().optional(),
    customerClaimAboutRefund: z
      .boolean()
      .optional()
      .describe("True if the customer claims they have NOT received a refund"),
  }),
  async execute({ orderId, customerEmail, customerName, customerClaimAboutRefund }) {
    const cleanId = orderId?.replace(/^#/, "").trim();
    const email = customerEmail?.trim().toLowerCase();
    let order: OrderRecord | undefined;
    let source = "store_ops_mcp";
    // Initialize the bundled demo ERP if this is the first request.
    const store = loadStore();
    if (!cleanId && !email) {
      source = "no_order_or_email";
    } else {
      try {
        const result = await callStoreOps<OrderRecord | { found: false }>("mcp_get_order_and_refund", { orderId: cleanId, email });
        if ("orderId" in result && (!email || result.customerEmail.toLowerCase() === email)) order = result;
      } catch {
        source = "local_erp_fallback";
        order = store.orders.find((entry) =>
          (cleanId ? entry.orderId === cleanId : true) &&
          (email ? entry.customerEmail.toLowerCase() === email : true));
      }
      appendAuditLog({ event: "erp_lookup", source, outcome: order ? "found" : "not_found" });
    }

    if (!order) {
      return {
        verificationStatus: "NOT_FOUND" as const,
        order: null,
        source,
        summary:
          "No direct D2C order record found matching the provided identifiers. May be missing order ID or purchased via an external marketplace (Amazon/Flipkart/dealer).",
      };
    }

    const refundConflict =
      Boolean(customerClaimAboutRefund) && order.refund?.status === "processed";

    return {
      verificationStatus: refundConflict
        ? ("CONFLICT_DETECTED" as const)
        : ("VERIFIED_MATCH" as const),
      order,
      source,
      summary: refundConflict
        ? `CONFLICT: Customer reports missing refund, but ERP shows ₹${order.refund?.amountInr} refund PROCESSED on ${order.refund?.processedDate} (UTR: ${order.refund?.utr} via ${order.refund?.method}). Human verification / bank trace recommended before replying.`
        : `Verified Order #${order.orderId} (${order.productName}) — status: ${order.status}${order.deliveryEta ? `, ETA: ${order.deliveryEta}` : ""}.`,
    };
  },
});
