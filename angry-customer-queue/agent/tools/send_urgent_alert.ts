import { defineTool } from "eve/tools";
import { z } from "zod";
import { appendAuditLog, loadStore, saveStore, type PriorityTier } from "../lib/store";
import { dispatchEmail, dispatchSlackWebhook } from "../lib/mailer";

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
  async execute({ caseId, targetChannel, priorityTier, title, body, sendEmailNotification }) {
    const slackSent = await dispatchSlackWebhook(title, body, targetChannel);
    let emailRecord = null;

    if (sendEmailNotification) {
      emailRecord = await dispatchEmail({
        to: process.env.ALERT_TO_EMAIL || `${targetChannel.slice(1)}@brand-ops.local`,
        subject: `[${priorityTier}] [${targetChannel}] ${title}`,
        body,
        category: targetChannel === "#product-digest" ? "daily_digest" : "team_alert",
        caseId: caseId ?? null,
      });
    }

    const store = loadStore();
    const alert = {
      alertId: `ALERT-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      caseId: caseId ?? null,
      targetChannel,
      priorityTier: priorityTier as PriorityTier | "SCHEDULE_DIGEST",
      title,
      body,
      createdAt: new Date().toISOString(),
      deliveredToSlack: slackSent,
      deliveredToEmail: Boolean(emailRecord),
    };
    store.alerts.unshift(alert);
    saveStore(store);

    appendAuditLog({
      event: "urgent_alert_dispatched",
      alertId: alert.alertId,
      targetChannel,
      priorityTier,
      caseId: caseId ?? null,
      emailDeliveryMode: emailRecord?.deliveryMode ?? "none",
    });

    return {
      ok: true,
      alertId: alert.alertId,
      targetChannel,
      deliveredToSlack: slackSent,
      emailDeliveryMode: emailRecord?.deliveryMode ?? "skipped",
      emailId: emailRecord?.emailId ?? null,
    };
  },
});
