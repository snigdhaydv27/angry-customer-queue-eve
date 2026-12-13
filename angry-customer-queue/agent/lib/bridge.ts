import { timingSafeEqual } from "node:crypto";
import { isActive, readStore, updateStore, type PendingAction, type StoreState } from "./store";
import { z } from "zod";

// Only new approvals in opt-in live installations are eligible for handoff.
export function exportEnabled() {
  return process.env.SUPPORT_DEMO_MODE === "0" && Boolean(process.env.SUPPORT_DISPATCH_KEY?.trim());
}
function authorizedBridge(request: Request, secret = process.env.SUPPORT_DISPATCH_KEY) {
  if (process.env.SUPPORT_DEMO_MODE !== "0" || !secret?.trim() || request.headers.has("origin")) return false;
  const expected = Buffer.from("Bearer " + secret);
  const provided = Buffer.from(request.headers.get("authorization") ?? "");
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}
function current(store: StoreState, a: PendingAction) {
  const c = store.cases.find((v) => v.caseId === a.caseId);
  if (
    a.type === "refund_or_cancel" &&
    (!a.recordVersion ||
      !store.orders.some(
        (o) =>
          o.orderId === a.orderId &&
          o.recordVersion === a.recordVersion &&
          o.customerEmail.toLowerCase() === a.target.toLowerCase(),
      ))
  )
    return false;
  return (
    c &&
    isActive(c) &&
    !c.legalHold &&
    !c.orderingConflict &&
    c.version === a.caseVersion &&
    a.status === "approved" &&
    a.decidedBy &&
    !c.messages.some((m) => m.eventKey && !m.classified)
  );
}
export function listWork(request: Request) {
  if (!authorizedBridge(request)) return new Response("Forbidden", { status: 403 });
  return Response.json(
    readStore((s) =>
      s.pendingActions
        .filter((a) => a.external?.state === "ready" && current(s, a))
        .reverse()
        .slice(0, 50)
        .map((a) => a.actionId),
    ),
    { headers: { "Cache-Control": "no-store" } },
  );
}
const command = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("claim") }),
  z.object({ operation: z.enum(["completed", "failed"]), reference: z.string().trim().min(1).max(160) }),
]);
export async function dispatchWork(request: Request, id: string) {
  if (!authorizedBridge(request)) return new Response("Forbidden", { status: 403 });
  const body = command.safeParse(await request.json().catch(() => null));
  if (!body.success) return new Response("Invalid operation", { status: 400 });
  const input = body.data;
  const result = updateStore((s) => {
    const a = s.pendingActions.find((v) => v.actionId === id);
    if (!a?.external) return;
    if (input.operation === "claim") {
      if (a.external.state !== "ready" || !current(s, a)) return;
      a.external = { state: "claimed", at: new Date().toISOString() };
      return {
        actionId: id,
        type: a.type === "refund_or_cancel" ? "finance_review_only" : a.type,
        recordVersion: a.recordVersion,
        orderId: a.orderId,
        actionType: a.actionType,
        amountInr: a.amountInr,
        platform: a.channel,
        sourceId: a.sourceId,
        handle: a.type === "public_reply" ? a.target : undefined,
        reply: a.type === "public_reply" ? a.draftContent : undefined,
      };
    }
    if (a.external.state === input.operation && a.external.reference === input.reference) return { ok: true };
    if (a.external.state !== "claimed") return;
    a.external = { state: input.operation, reference: input.reference, at: new Date().toISOString() };
    if (input.operation === "completed" && a.type === "public_reply") {
      const message = s.cases
        .find((c) => c.caseId === a.caseId)
        ?.messages.find((m) => m.sourceId === a.sourceId && m.channel === a.channel);
      if (message) message.deliveredAt = a.external.at;
    }
    return { ok: true };
  });
  return result
    ? Response.json(result, { headers: { "Cache-Control": "no-store" } })
    : new Response("Closed, stale or unknown action", { status: 409 });
}

const field = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[^\r\n]+$/);
const money = z
  .number()
  .nonnegative()
  .refine((v) => Number.isSafeInteger(Math.round(v * 100)) && Math.round(v * 100) / 100 === v);
const record = z
  .object({
    recordVersion: z.number().int().positive().safe(),
    orderId: z.string().regex(/^\d{1,32}$/),
    customerName: field,
    customerEmail: z.string().email().toLowerCase(),
    customerPhone: field,
    productName: field,
    productCategory: field,
    amountInr: money,
    orderDate: field,
    status: z.enum(["processing", "shipped", "delayed", "delivered", "cancelled"]),
    deliveryEta: field.nullable(),
    technicianAssigned: field.nullish(),
    refund: z.object({
      status: z.enum(["none", "initiated", "processed", "failed"]),
      amountInr: money,
      processedDate: field.nullable(),
      utr: field.nullable(),
      method: field.nullable(),
      note: z.string().max(500),
    }),
  })
  .strict()
  .refine((o) => o.refund.amountInr <= o.amountInr);
export async function importOrder(request: Request) {
  const key = process.env.SUPPORT_RECORDS_KEY;
  if (!key || key === process.env.SUPPORT_DISPATCH_KEY || !authorizedBridge(request, key))
    return new Response("Forbidden", { status: 403 });
  const parsed = record.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response("Invalid order snapshot", { status: 400 });
  const next = parsed.data;
  const ok = updateStore((s) => {
    const index = s.orders.findIndex((o) => o.orderId === next.orderId);
    if (index >= 0 && (s.orders[index].recordVersion ?? 0) >= next.recordVersion) return false;
    if (index < 0) s.orders.push(next);
    else s.orders[index] = next;
    for (const a of s.pendingActions)
      if (a.orderId === next.orderId && a.external?.state === "ready") a.status = "superseded";
    return true;
  });
  return new Response(null, { status: ok ? 204 : 409 });
}
