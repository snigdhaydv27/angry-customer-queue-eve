import { reviewCriticalEmail } from "./critical-email";
import { seedOrder } from "./demo-orders";
import { matchesBuyer, mismatchSummary, missingIdentity, unknownOrder } from "./order-identity";
import {
  createInitialSeedState,
  previewStore,
  isActive,
  type StoreState,
} from "./store";
import { inboundSchema, recordIntake } from "./intake";
import { financialIntent, simpleRemote, languageOf } from "./signals";
import { computeDeterministicPriority } from "./priority";
import { changeCase } from "./workflow";
import { acknowledgeAlert } from "./operator";
import { z } from "zod";

export function previewEnabled() {
  return (
    process.env.VERCEL === "1" &&
    process.env.SUPPORT_DEMO_MODE !== "0" &&
    !process.env.SUPPORT_OPERATOR_KEYS &&
    !process.env.SUPPORT_OPERATOR_KEY &&
    !process.env.SUPPORT_ADAPTER_KEY
  );
}
const action = z.object({
  path: z.string().max(200),
  body: z.unknown(),
  at: z.iso.datetime(),
});
const complaint = inboundSchema.extend({
  sourceEventId: z.string().uuid(),
  text: z.string().trim().min(1).max(4000),
});
function apply(s: StoreState, { path, body, at }: z.infer<typeof action>) {
  const [kind, id, op] = path.split("/");
  if (path === "orders") return seedOrder(body, true);
  if (kind === "cases" && op === "change")
    return changeCase(id, "Demo", body, true);
  if (kind === "alerts" && op === "acknowledge")
    return acknowledgeAlert(id, "Demo") ? {} : null;
  if (kind === "approvals" && id === "critical-email") return reviewCriticalEmail(op, "Demo", body);
  if (kind === "approvals") {
    const a = s.approvalRequests?.find((v) => v.sessionId === id && v.interactionId === op);
    const choice = z
      .object({ decision: z.enum(["approve", "deny"]) })
      .parse(body);
    if (
      !a ||
      a.outcome ||
      !s.cases.some(
        (c) =>
          isActive(c) &&
          c.caseId === a.caseId &&
          c.version === a.caseVersion &&
          !c.legalHold &&
          !c.orderingConflict,
      )
    )
      return null;
    a.outcome =
      choice.decision === "approve" ? "Approved (simulation)" : "Denied";
    a.decidedBy = "Demo";
    return {};
  }
  if (
    kind !== "email" &&
    kind !== "webchat" &&
    kind !== "instagram" &&
    kind !== "x"
  )
    return null;
  const p = complaint.parse(body);
  const { c, m, duplicate } = recordIntake(
    kind,
    { ...p, occurredAt: at },
    p.sourceEventId,
  );
  if (duplicate) return { status: "assessed", message: "Already recorded." };
  m.id = p.sourceEventId;
  m.receivedAt = at;
  m.classified = true;
  m.intakeStatus = "Rules demo";
  const reference = m.orderIdHint ?? c.orderId;
  const candidates = s.orders.filter((o) =>
    reference ? o.orderId === reference : o.customerEmail.toLowerCase() === m.senderEmail,
  );
  const candidate = candidates.length === 1 ? candidates[0] : undefined;
  const order = candidate && matchesBuyer(candidate, m.senderEmail, m.senderName) ? candidate : undefined;
  c.orderId ??= order?.orderId ?? null;
  const intent = financialIntent(m.text);
  const conflict = order?.refund?.status === "processed" && intent.refund;
  const reach = kind === "instagram" && m.senderHandle === "divya.cooks";
  const safety = c.messages.some((v) => v.incident?.safety),
    fraud = c.messages.some((v) => v.incident?.fraud);
  const simple = kind === "webchat" && simpleRemote(m.text);
  const rank = computeDeterministicPriority({
    channel: kind,
    followers: reach ? 12000 : 0,
    messageCount: c.messages.length,
    recordConflict: !!conflict,
    intentFlippedToCancel: intent.cancel && c.messages.length > 1,
    dimensions: {
      physicalSafety: safety ? "critical" : "none",
      legalRegulatory: c.legalHold ? "formal_notice" : "none",
      staffFraudMisconduct: fraud ? "suspected" : "none",
      publicPrRisk: reach ? "high" : "none",
      financialOrStateConflict: !!conflict,
      simpleSelfService: simple,
    },
  });
  c.priorityTier = rank.priorityTier;
  c.tierRank = rank.tierRank;
  c.subScore = rank.subScore;
  c.activeIntent = intent.cancel
    ? intent.refund
      ? "cancel_refund"
      : "cancel"
    : intent.refund
      ? "refund"
      : simple
        ? "troubleshooting"
        : "support";
  const summary = c.legalHold
    ? "Legal hold. No customer contact."
    : safety
      ? "Physical risk. Field safety review required."
      : fraud
        ? "Possible staff misconduct. Review privately."
        : conflict
          ? "Refund already processed. Verify settlement before taking action."
          : intent.cancel || intent.refund
            ? "Check the order and obtain finance approval."
            : reach
              ? "High public reach. Review a private follow-up request."
              : simple
                ? "Remote troubleshooting."
                : "Review the customer request.";
  Object.assign(c.trace, {
    reasoningSummary: summary,
    languageDetected: languageOf(m.text),
    guardrailsApplied: rank.guardrailsApplied,
    recordVerification: conflict
      ? "CONFLICT_DETECTED"
      : order
        ? "VERIFIED_MATCH"
        : "NOT_FOUND",
    recordSummary: order
      ? "Demo order #" + order.orderId + " · " + order.status
      : !m.senderEmail ? missingIdentity : candidate ? mismatchSummary : unknownOrder,
  });
  if (simple && !safety && !fraud && !c.legalHold)
    m.customerReply =
      "Check battery polarity and the remote lock indicator. If it still fails, ask support for model-specific help.";
  for (const [flag, team, tier] of [
    ["safety", "#field-safety", "P0_SAFETY"],
    ["legal", "#legal-urgent", "P0_LEGAL"],
    ["fraud", "#fraud-ops", "P1_FRAUD"],
  ] as const) {
    if (!m.incident?.[flag]) continue;
    s.alerts.unshift({
      alertId: m.id + flag,
      incidentId: m.id,
      caseId: c.caseId,
      targetChannel: team,
      priorityTier: tier,
      title: "Review " + flag + " report",
      body: m.text,
      createdAt: at,
      deliveredToSlack: false,
      deliveredToEmail: false,
    });
  }
  if (!c.legalHold && m.audience === "public")
    (s.approvalRequests ??= []).push({
      caseId: c.caseId,
      caseVersion: c.version,
      interactionId: m.id,
      sessionId: "preview",
      address: "",
      tool: "post_public_reply",
      review: {
        draft:
          m.safetyDraft ??
          "Please send us a private message so we can look into this. Please keep personal details off this thread.",
      },
    });
  return {
    status: "assessed",
    caseId: c.caseId,
    autoMergeReason: m.autoMergeReason,
    message: c.caseId + " · " + c.priorityTier,
    reply: summary,
    customerReply: c.legalHold ? undefined : m.customerReply,
  };
}
export async function previewRequest(request: Request) {
  if (!previewEnabled() || request.headers.get("x-queue-preview") !== "1")
    return new Response("Disabled", { status: 403 });
  const raw = await request.text();
  if (raw.length > 200000)
    return new Response("Demo full. Reload to restart.", { status: 413 });
  try {
    const events = z.array(action).max(80).parse(JSON.parse(raw));
    const s = createInitialSeedState();
    return await previewStore.run(s, async () => {
      let result: unknown = {};
      for (const event of events) {
        result = await apply(s, event);
        if (!result)
          return new Response("Case changed. Check the queue.", {
            status: 409,
          });
        if (result instanceof Response) {
          if (!result.ok) return result;
          result = await result.json();
        }
      }
      return Response.json(
        {
          result,
          queue: {
            revision: events.length,
            approvalAccess: { actor: "Demo", review: true, finance: false },
            reset: true,
            changes: [],
            cases: s.cases,
            archived: s.cases.filter((c) => !isActive(c)).length,
            alerts: s.alerts,
            approvals: s.approvalRequests ?? [],
            outbox: s.outbox,
            spikes: [],
          },
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    });
  } catch {
    return new Response(
      "Invalid demo input or session limit reached. Reload to restart.",
      { status: 400 },
    );
  }
}
