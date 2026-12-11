import { defineTool } from "eve/tools";
import { z } from "zod";
import { loadStore } from "../lib/store";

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
    const store = loadStore();
    const cleanId = orderId?.replace(/^#/, "").trim();

    let order = cleanId ? store.orders.find((o) => o.orderId === cleanId) : undefined;
    if (!order && customerEmail) {
      order = store.orders.find(
        (o) => o.customerEmail.toLowerCase() === customerEmail.trim().toLowerCase()
      );
    }
    if (!order && customerName) {
      const target = customerName.trim().toLowerCase();
      order = store.orders.find(
        (o) =>
          o.customerName.toLowerCase() === target ||
          o.customerName.toLowerCase().includes(target)
      );
    }

    if (!order) {
      return {
        verificationStatus: "NOT_FOUND" as const,
        order: null,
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
      summary: refundConflict
        ? `CONFLICT: Customer reports missing refund, but ERP shows ₹${order.refund?.amountInr} refund PROCESSED on ${order.refund?.processedDate} (UTR: ${order.refund?.utr} via ${order.refund?.method}). Human verification / bank trace recommended before replying.`
        : `Verified Order #${order.orderId} (${order.productName}) — status: ${order.status}${order.deliveryEta ? `, ETA: ${order.deliveryEta}` : ""}.`,
    };
  },
});
