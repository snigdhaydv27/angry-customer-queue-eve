import { defineTool } from "eve/tools";
import { z } from "zod";
import { readStore, loadStore } from "../lib/store";
import { eventKeyFromTurn, findEvent, alertUrgentCase } from "../lib/intake";
import { escalate } from "../lib/escalations";

export default defineTool({
  description:
    "Send an immediate internal escalation alert to specialist teams (#field-safety, #legal-urgent, #fraud-ops, #nandini-triage, #product-digest). Dispatches to the Control Room, optional Slack webhook, and Email (Resend/SMTP or Local Outbox).",
  inputSchema: z.object({
    caseId: z.string().nullable().optional(),
    targetChannel: z.enum([
      "#field-safety",
      "#legal-urgent",
      "#fraud-ops",
      "#nandini-triage",
      "#product-digest",
    ]),
    priorityTier: z.enum([
      "P0_SAFETY",
      "P0_LEGAL",
      "P1_FRAUD",
      "P1_PR_VIRAL",
      "P2_CONFLICT",
      "P2_STANDARD",
      "P3_SIMPLE_FIX",
      "SCHEDULE_DIGEST",
    ]),
    title: z.string(),
    body: z.string(),
    sendEmailNotification: z.boolean().optional().default(true),
  }),
  async execute({ caseId, targetChannel, priorityTier, title, body, sendEmailNotification }, ctx) {
    const event = readStore((s) => findEvent(s, eventKeyFromTurn(ctx)), {
      tokens: ["event:" + eventKeyFromTurn(ctx)],
    });
    if (!event || event.c.caseId !== caseId || event.c.status === "closed")
      return { ok: false, reason: "Current event required." };
    if (targetChannel !== "#nandini-triage") {
      const alerts = await alertUrgentCase(event.c, event.m);
      const match = alerts.find((a) => a.targetChannel === targetChannel);
      return match
        ? { ok: true, alertId: match.alertId, targetChannel }
        : { ok: false, reason: "No matching incident." };
    }
    if (event.c.legalHold) return { ok: false, reason: "Legal hold" };
    const alert = await escalate({
      caseId: event.c.caseId,
      incidentId: event.m.id,
      targetChannel,
      priorityTier: event.c.priorityTier,
      title: "Review " + event.c.caseId,
      body: "Check the current case in the Control Room.",
      sendEmailNotification,
    });
    const emailRecord = loadStore().outbox.find((email) => email.emailId === alert.emailId);
    return {
      ok: true,
      alertId: alert.alertId,
      targetChannel,
      deliveredToSlack: alert.deliveredToSlack,
      emailStatus: emailRecord?.status ?? "skipped",
      providerMessageId: emailRecord?.providerMessageId,
      emailDeliveryMode: emailRecord?.deliveryMode ?? "skipped",
      emailId: emailRecord?.emailId ?? null,
    };
  },
});
