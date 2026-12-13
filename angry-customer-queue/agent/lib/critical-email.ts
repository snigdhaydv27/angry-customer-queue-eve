import { z } from "zod";
import { dispatchEmail } from "./mailer";
import { appendAuditLog, isActive, previewStore, readStore, updateStore, type StoreState, type SupportCase } from "./store";

function destination(c: SupportCase) {
  if (!isActive(c) || c.tierRank !== 0 || c.orderingConflict) return;
  const m = c.messages.at(-1);
  const legal = c.legalHold || c.priorityTier === "P0_LEGAL";
  if (!legal && c.priorityTier === "P0_SAFETY" && m?.audience === "private" &&
      m.senderEmail && m.senderEmail === c.customerEmail && z.email().safeParse(m.senderEmail).success)
    return { to: m.senderEmail, tool: "critical_customer_email" };

  // Internal follow-ups never take their recipient from a complaint or editor.
  const team = legal ? "legal-urgent" : "field-safety";
  const configured = !previewStore.getStore() &&
    (process.env[legal ? "ALERT_TO_LEGAL_URGENT" : "ALERT_TO_FIELD_SAFETY"] || process.env.ALERT_TO_EMAIL);
  const to = configured || team + "@brand-ops.local";
  if (!z.email().safeParse(to).success || to.toLowerCase() === c.customerEmail?.toLowerCase()) return;
  return { to, tool: "critical_team_email", team };
}

export function queueCriticalEmail(store: StoreState, c: SupportCase, advice: string) {
  const route = destination(c);
  const m = c.messages.at(-1);
  if (!route || !m?.eventKey) return;
  const { to, tool, team } = route;
  const approvals = (store.approvalRequests ??= []);
  const key = (team ? team + "-" : "safety-") + m.eventKey + "-";
  const interactionId = key + c.version;
  if (approvals.some(a => a.interactionId === interactionId ||
      (a.interactionId.startsWith(key) && a.decision)) ||
      (!team && store.outbox.some(e => e.category === "customer_reply" && e.messageId === m.id))) return;
  approvals.unshift({
    interactionId, sessionId: "critical-email", address: "", tool,
    caseId: c.caseId, caseVersion: c.version, draftVersion: 1,
    review: team ? {
      toEmail: to,
      subject: (team === "legal-urgent" ? "Legal review requested" : "Safety follow-up requested") + " · " + c.caseId,
      body: [
        team === "legal-urgent" ? "Hello Legal team," : "Hello Field Safety team,",
        "Please review " + c.caseId + " in the Support Control Room and confirm who is handling it.",
        team === "legal-urgent"
          ? "Customer contact is on hold. Please advise the support lead on the next steps."
          : "Please confirm the immediate safety measures and advise the support lead on the next steps.",
        "Customer Support",
      ].join("\n\n"),
    } : {
      toEmail: to,
      subject: "Urgent safety guidance · " + c.caseId,
      body: ["Hello,", "Thank you for reporting this. Your safety comes first.", advice,
        "When you are safe, please let us know whether anyone needs further assistance. You can reply to this email and quote " + c.caseId + ".",
        "Customer Support"].join("\n\n"),
    },
  });
}

const edit = z.object({
  decision: z.enum(["approve", "save"]),
  draftVersion: z.number().int().positive(),
  subject: z.string().trim().min(1).max(200).regex(/^[^\r\n\0]+$/),
  body: z.string().trim().min(1).max(10000),
});
const input = z.union([edit, z.object({ decision: z.literal("deny"), draftVersion: z.number().int().positive() })]);

export async function reviewCriticalEmail(id: string, actor: string, raw: unknown) {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return new Response("Check the subject and message.", { status: 400 });
  const data = parsed.data;
  const reserved = updateStore(store => {
    const a = store.approvalRequests?.find(v => v.interactionId === id && v.sessionId === "critical-email");
    if (!a || a.outcome || a.draftVersion !== data.draftVersion) return;
    const c = store.cases.find(v => v.caseId === a.caseId);
    if (!c || c.version !== a.caseVersion) return;
    const route = destination(c);
    if (!route || route.tool !== a.tool || route.to !== a.review.toEmail) return;
    const m = c.messages.at(-1)!;
    if (data.decision !== "deny") {
      a.review.subject = data.subject;
      a.review.body = data.body;
      a.draftVersion++;
    }
    if (data.decision !== "save") {
      a.decision = data.decision;
      a.decidedBy = actor;
      a.outcome = data.decision === "deny" ? "Denied" : "Sending";
    }
    return { internal: !!route.team, to: route.to, caseId: c.caseId, caseVersion: c.version, messageId: m.id };
  });
  if (!reserved) return new Response("Draft changed or already reviewed. Refresh the case.", { status: 409 });
  appendAuditLog({ event: "critical_email_review", actor, caseId: reserved.caseId, decision: data.decision });
  if (data.decision !== "approve") return Response.json({ status: data.decision });
  const { internal, ...mail } = reserved;
  const record = await dispatchEmail({
    ...mail, subject: data.subject, body: data.body, category: internal ? "team_alert" : "customer_reply",
    idempotencyKey: (internal ? "team-follow-up/" : "reply/") + reserved.caseId + "/" + reserved.caseVersion + "/" + reserved.messageId,
    receipt: previewStore.getStore() ? { deliveryMode: "local_outbox", status: "demo_outbox" } : undefined,
    canSend: () => readStore(s => {
      const c = s.cases[0];
      return !!c && c.version === reserved.caseVersion && destination(c)?.to === reserved.to &&
        c.messages.at(-1)?.id === reserved.messageId;
    }, { caseId: reserved.caseId }),
  });
  updateStore(s => {
    const a = s.approvalRequests?.find(v => v.interactionId === id);
    if (a) a.outcome = record.status === "demo_outbox" ? "Approved · demo outbox" :
      record.status === "failed" ? "Send failed" : "Approved · accepted by provider";
    const m = s.cases[0]?.messages.find(v => v.id === reserved.messageId);
    if (m && !internal) m.safetyReceipt = record.status;
  }, { caseId: reserved.caseId });
  return Response.json({ status: record.status, emailId: record.emailId });
}
