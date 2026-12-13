import { z } from "zod";
import { updateStore } from "./store";
import { inboundSchema } from "./intake";

const demoOrder = z.object({
  orderId: inboundSchema.shape.orderId.unwrap(),
  customerName: inboundSchema.shape.senderName,
  customerEmail: z.string().trim().toLowerCase().optional(),
  productName: z.string().trim().max(250).optional(),
  productCategory: z.string().trim().max(100).optional(),
  status: z.enum(["processing", "shipped", "delayed", "delivered", "cancelled"]).optional(),
  refundStatus: z.enum(["none", "processed"]).optional(),
  amountInr: z.number().nonnegative().optional(),
});

export function seedOrder(input: unknown, createOnly: boolean) {
  const parsed = demoOrder.safeParse(input);
  if (!parsed.success)
    return Response.json({ error: "Check the order ID, customer, product and amount." }, { status: 400 });
  const body = parsed.data;
  const cleanId = body.orderId.replace(/^#/, "");
  const email = body.customerEmail;
  const fallback = "customer." + cleanId.toLowerCase() + "@example.com";
  if (!z.email().safeParse(email || fallback).success)
    return Response.json({ error: "Enter a valid customer email." }, { status: 400 });
  const record = updateStore((store) => {
    const existingIdx = store.orders.findIndex((o) => o.orderId === cleanId);
    const prior = store.orders[existingIdx];
    if (
      prior &&
      (createOnly || prior.refund?.status === "processed" ||
        prior.refund?.status === "initiated" ||
        store.cases.some((c) => c.orderId === cleanId))
    )
      return null;
    const record = {
      orderId: cleanId,
      customerName: body.customerName || "Custom Customer",
      customerEmail: email || store.orders[existingIdx]?.customerEmail || fallback,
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
  if (!record)
    return Response.json(
      { error: "Order ID already in use. Choose a new order number." },
      { status: 409 },
    );
  return { ok: true, order: record };
}
