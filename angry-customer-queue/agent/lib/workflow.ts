import { matchesBuyer, namesConflict } from "./order-identity";
import { prepareCriticalEmail, safetyAdvice, publicSafetyDraft } from "./intake";
import { z } from "zod";
import { appendAuditLog, isActive, updateStore } from "./store";

const changeSchema = z.object({
  action: z.enum([
    "claim",
    "transfer",
    "resolve",
    "reopen",
    "merge",
    "dismiss",
    "release",
    "assess",
    "chronology",
  ]),
  version: z.number().int().positive(),
  value: z.string().trim().max(500).optional(),
  messageId: z.string().optional(),
  force: z.boolean().optional(),
  otherVersion: z.number().int().optional(),
});

export function changeCase(caseId: string, actor: string, input: unknown, reviewer = false) {
  const parsed = changeSchema.safeParse(input);
  if (!parsed.success) return new Response("Invalid case change", { status: 400 });
  const { action, value, version, otherVersion, messageId, force } = parsed.data;
  let keptId = caseId, keptVersion = version;
  const outcome = updateStore((store) => {
    let c = store.cases.find((v) => v.caseId === caseId);
    if (!c || !c.messages.length || c.version !== version) return "Case changed. Refresh before acting.";
    if (isActive(c) === (action === "reopen")) return "Case status changed.";
    if (
      !reviewer &&
      (["release", "dismiss", "assess", "chronology", "merge"].includes(action) ||
        (["resolve", "reopen"].includes(action) &&
          (c.tierRank === 0 || c.priorityTier === "P1_FRAUD" || c.legalHold)))
    )
      return "Specialist reviewer required.";
    const now = new Date().toISOString();
    let note: string = action;
    if (action === "claim") {
      if (c.owner && c.owner !== actor) return "Already assigned to " + c.owner;
      c.owner = actor;
      c.status = "in_progress";
    } else if (action === "transfer") {
      if (!reviewer && c.owner !== actor) return "Only the owner or a reviewer may transfer this case.";
      if (!value || value.length > 80) return "Enter an operator name.";
      if (
        process.env.SUPPORT_OPERATOR_KEYS &&
        !Object.hasOwn(JSON.parse(process.env.SUPPORT_OPERATOR_KEYS), value)
      )
        return "Unknown operator.";
      note = "Transferred to " + value;
      c.owner = value;
      c.status = "in_progress";
    } else if (action === "chronology") {
      if (!value || !c.orderingConflict) return "Confirm the current customer request first.";
      c.orderingConflict = false;
      note = "Message chronology confirmed · " + value;
      c.version++;
    } else if (action === "assess" || action === "dismiss" || action === "release") {
      const m = c.messages.find((entry) => entry.id === messageId);
      if (!m || !value) return "Select a single report and document the review.";
      if (action === "assess") {
        if (!m.eventKey || m.classified) return "Already assessed.";
        m.classified = true;
        m.intakeStatus = "Human reviewed";
        m.intent = "manual_review";
        if (c.messages.at(-1) === m) c.activeIntent = m.intent;
      } else {
        if (!m.classified) return "Assess this report first.";
        const flag = action === "dismiss" ? "safety" : "legal";
        if (!m.incident?.[flag]) return "This flag is no longer active.";
        m.incident[flag] = false;
        if (flag === "safety") {
          delete m.safetyDraft;
          if (!m.deliveredAt) delete m.customerReply;
        }
        const tier = flag === "safety" ? "P0_SAFETY" : "P0_LEGAL";
        for (const a of store.alerts)
          if (a.caseId === caseId && a.incidentId === m.id && a.priorityTier === tier) {
            a.acknowledgedAt ??= now;
            a.acknowledgedBy ??= actor;
          }
      }
      const hazard = c.messages.some((msg) => msg.incident?.safety);
      c.legalHold = c.messages.some((msg) => msg.incident?.legal);
      if (action === "release" && !c.legalHold) {
        for (const msg of c.messages) {
          if (!msg.incident?.safety || msg.deliveredAt) continue;
          const advice = safetyAdvice(msg.text, c.trace.languageDetected);
          if (msg.channel === "webchat") msg.customerReply ??= advice;
          else msg.safetyDraft = msg.audience === "public" ? publicSafetyDraft : advice;
        }
      }
      const fraud = c.messages.some((msg) => msg.incident?.fraud);
      const pending = c.messages.some((msg) => msg.eventKey && !msg.classified);
      if (action !== "assess" || c.priorityTier === "P1_REVIEW") {
        c.priorityTier = hazard
          ? "P0_SAFETY"
          : c.legalHold
            ? "P0_LEGAL"
            : fraud
              ? "P1_FRAUD"
              : pending
                ? "P1_REVIEW"
                : "P2_STANDARD";
        c.tierRank = hazard || c.legalHold ? 0 : fraud || pending ? 1 : 2;
        c.subScore = hazard ? 1000 : c.legalHold ? 950 : fraud ? 900 : pending ? 850 : 350;
      }
      c.status = c.owner ? "in_progress" : hazard || c.legalHold || fraud ? "escalated_urgent" : "open";
      c.version++;
      note = action + " · " + m.id + " · " + value;
      c.trace.reasoningSummary = note;
      c.trace.guardrailsApplied.push("REVIEWER_" + action.toUpperCase());
    } else if (action === "resolve") {
      if (c.messages.some((m) => m.eventKey && !m.classified))
        return "Review outstanding messages before closing.";
      if (
        store.alerts.some(
          (a) =>
            a.caseId === caseId &&
            !a.acknowledgedAt &&
            ["#field-safety", "#legal-urgent", "#fraud-ops"].includes(a.targetChannel),
        )
      )
        return "Acknowledge each specialist report before closing.";
      if (!value) return "A resolution note is required.";
      if (c.owner && c.owner !== actor) return "Transfer ownership before closing.";
      c.owner = actor;
      c.resolution = value;
      c.status = "closed";
      c.version++;
      note = "Closed · " + value;
    } else if (action === "reopen") {
      c.status = c.tierRank === 0 ? "escalated_urgent" : "open";
      c.owner = undefined;
      c.resolution = undefined;
      c.version++;
    } else {
      let other = store.cases.find((v) => v.caseId === value);
      if (!other || other === c || !isActive(other) || other.version !== otherVersion)
        return "Check both active case IDs and versions.";
      if (!force) return "Only force merge is supported.";
      const hints = new Set(
        [...c.messages, ...other.messages]
          .map((m) => m.orderIdHint)
          .concat([c.orderId ?? undefined, other.orderId ?? undefined])
          .filter(Boolean),
      );
      if (hints.size > 1) return "Cannot merge cases with different order IDs.";
      // Check both original versions before choosing the case that owns the order.
      if (!c.orderId && other.orderId) [c, other] = [other, c];
      keptId = c.caseId;
      keptVersion = c.version;
      if (c.customerEmail && other.customerEmail &&
          (c.customerEmail.trim().toLowerCase() !== other.customerEmail.trim().toLowerCase() ||
           namesConflict(c.customerName, other.customerName))) {
        const linkedId = c.orderId;
        const order = store.orders.find(o => o.orderId === linkedId);
        if (!order || !matchesBuyer(order, c.customerEmail, c.customerName))
          return "Neither case has a verified buyer for this order.";
        const sameOrder = other.orderId === order.orderId || other.messages.some(m => m.orderIdHint === order.orderId);
        const sameName = other.customerName.trim().toLowerCase() !== "unknown customer" &&
          !namesConflict(order.customerName, other.customerName);
        if (!sameOrder && !sameName)
          return "The other complaint needs a matching buyer name or order ID.";
      }
      const newer =
        Date.parse(other.messages.at(-1)?.occurredAt ?? other.updatedAt) >
        Date.parse(c.messages.at(-1)?.occurredAt ?? c.updatedAt);
      if (newer) {
        c.activeIntent = other.activeIntent;
        c.trace = other.trace;
      }
      c.messages.push(...other.messages);
      c.messages.sort(
        (a, b) => Date.parse(a.occurredAt ?? a.receivedAt) - Date.parse(b.occurredAt ?? b.receivedAt),
      );
      c.customerEmail ??= other.customerEmail;
      c.orderId ??= other.orderId;
      c.customerHandles = [...new Set([...c.customerHandles, ...other.customerHandles])];
      c.legalHold ||= other.legalHold;
      c.orderingConflict ||= other.orderingConflict;
      if (
        other.tierRank < c.tierRank ||
        (other.tierRank === c.tierRank &&
          (other.priorityTier === "P1_FRAUD" ||
            (c.priorityTier !== "P1_FRAUD" && other.subScore > c.subScore)))
      ) {
        c.priorityTier = other.priorityTier;
        c.tierRank = other.tierRank;
        c.subScore = other.subScore;
      }
      c.version++;
      c.createdAt = [c.createdAt, other.createdAt].sort()[0];
      c.trace.possibleRelatedCases = c.trace.possibleRelatedCases.filter(
        (id) => id !== other.caseId && id !== keptId,
      );
      c.trace.identityLinkStatus = "FORCE_MERGED";
      c.trace.guardrailsApplied.push("REVIEWER_FORCE_MERGE");
      c.owner = actor;
      c.status = "in_progress";
      (c.history ??= []).push(...(other.history ?? []));
      note = "Force-merged " + other.caseId;
      for (const a of store.alerts)
        if (a.caseId === other.caseId) {
          a.caseId = keptId;
          a.dedupeKey = a.dedupeKey?.replace(other.caseId + "/", keptId + "/");
        }
      for (const e of store.outbox) if (e.caseId === other.caseId) e.caseId = keptId;
      other.status = "closed";
      other.version++;
      other.resolution = "Merged into " + keptId;
      other.messages = [];
      other.history = [{ actor, at: now, note: other.resolution }];
    }
    prepareCriticalEmail(store, c);
    (c.history ??= []).push({ actor, at: now, note });
    return null;
  });
  if (outcome) return new Response(outcome, { status: 409 });
  appendAuditLog({ event: "case_change", action: force && action === "merge" ? "force_merge" : action, caseId: keptId, actor, version: keptVersion });
  return Response.json({ ok: true, caseId: keptId });
}
