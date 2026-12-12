import { z } from "zod";
import { appendAuditLog, isActive, updateStore } from "./store";

const changeSchema = z.object({
  action: z.enum(["claim", "transfer", "resolve", "reopen", "merge"]),
  version: z.number().int().positive(),
  value: z.string().trim().max(500).optional(),
  otherVersion: z.number().int().optional(),
});

export function changeCase(caseId: string, actor: string, input: unknown) {
  const parsed = changeSchema.safeParse(input);
  if (!parsed.success) return new Response("Invalid case change", { status: 400 });
  const { action, value, version, otherVersion } = parsed.data;
  const outcome = updateStore((store) => {
    const c = store.cases.find((v) => v.caseId === caseId);
    if (!c || !c.messages.length || c.version !== version) return "Case changed. Refresh before acting.";
    if (isActive(c) === (action === "reopen")) return "Case status changed.";
    const now = new Date().toISOString();
    let note: string = action;
    if (action === "claim") {
      if (c.owner && c.owner !== actor) return "Already assigned to " + c.owner;
      c.owner = actor;
      c.status = "in_progress";
    } else if (action === "transfer") {
      if (!value || value.length > 80) return "Enter an operator name.";
      if (
        process.env.SUPPORT_OPERATOR_KEYS &&
        !Object.hasOwn(JSON.parse(process.env.SUPPORT_OPERATOR_KEYS), value)
      )
        return "Unknown operator.";
      note = "Transferred to " + value;
      c.owner = value;
      c.status = "in_progress";
    } else if (action === "resolve") {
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
      const other = store.cases.find((v) => v.caseId === value);
      if (!other || other === c || !isActive(other) || other.version !== otherVersion)
        return "Check both active case IDs and versions.";
      if (
        (c.customerEmail && other.customerEmail && c.customerEmail !== other.customerEmail) ||
        (c.orderId && other.orderId && c.orderId !== other.orderId)
      )
        return "Conflicting order or identity.";
      const hints = new Set(
        [...c.messages, ...other.messages]
          .map((m) => m.orderIdHint)
          .concat([c.orderId ?? undefined, other.orderId ?? undefined])
          .filter(Boolean),
      );
      if (hints.size > 1) return "Different order references.";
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
        (id) => id !== other.caseId && id !== caseId,
      );
      c.trace.guardrailsApplied.push("OPERATOR_VERIFIED_LINK");
      c.owner = actor;
      c.status = "in_progress";
      (c.history ??= []).push(...(other.history ?? []));
      note = "Verified identity and merged " + other.caseId;
      for (const a of store.alerts)
        if (a.caseId === other.caseId) {
          a.caseId = caseId;
          a.dedupeKey = a.dedupeKey?.replace(other.caseId + "/", caseId + "/");
        }
      for (const e of store.outbox) if (e.caseId === other.caseId) e.caseId = caseId;
      other.status = "closed";
      other.version++;
      other.resolution = "Merged into " + caseId;
      other.messages = [];
      other.history = [{ actor, at: now, note: other.resolution }];
    }
    (c.history ??= []).push({ actor, at: now, note });
    return null;
  });
  if (outcome) return new Response(outcome, { status: 409 });
  appendAuditLog({ event: "case_change", action, caseId, actor, version });
  return Response.json({ ok: true });
}
