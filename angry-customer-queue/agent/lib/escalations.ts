import { randomUUID } from "node:crypto";
import { dispatchEmail, dispatchSlackWebhook } from "./mailer";
import { callStoreOps } from "./store-ops-client";
import { appendAuditLog, loadStore, saveStore, type TeamAlert } from "./store";
import type { EmailReceipt } from "./email-transport.mts";

type AlertInput = Pick<TeamAlert, "caseId" | "targetChannel" | "priorityTier" | "title" | "body" | "followUpFor"> & {
  sendEmailNotification: boolean;
};

const inProgress = new Map<string, Promise<TeamAlert>>();

export async function escalate(input: AlertInput): Promise<TeamAlert> {
  const key = input.caseId && `${input.caseId}/${input.priorityTier}/${input.targetChannel}/${input.followUpFor ?? "initial"}`;
  if (!key) return deliver(input);
  const previous = loadStore().alerts.find((alert) => alert.dedupeKey === key);
  if (previous) return previous;
  const pending = inProgress.get(key);
  if (pending) return pending;
  const operation = deliver(input, key);
  inProgress.set(key, operation);
  try {
    return await operation;
  } finally {
    inProgress.delete(key);
  }
}

async function deliver(input: AlertInput, dedupeKey?: string): Promise<TeamAlert> {
  const { caseId, targetChannel, priorityTier, title, body, followUpFor, sendEmailNotification } = input;
  const alert: TeamAlert = {
    alertId: `ALERT-${randomUUID()}`, caseId, targetChannel, priorityTier, title, body, followUpFor, dedupeKey,
    createdAt: new Date().toISOString(), deliveredToSlack: false, deliveredToEmail: false,
  };
  const initial = loadStore();
  initial.alerts.unshift(alert);
  saveStore(initial);
  const slack = dispatchSlackWebhook(title, body, targetChannel);
  let emailSource = "skipped";
  const email = sendEmailNotification ? await (async () => {
    const team = targetChannel.slice(1);
    const category = targetChannel === "#product-digest" ? "daily_digest" : "team_alert";
    if (caseId) {
      try {
        const result = await callStoreOps<{ to: string; subject: string; body: string; receipt: EmailReceipt }>(
          "send_internal_escalation", { caseId, team, followUp: Boolean(followUpFor) });
        emailSource = "store_ops_mcp";
        return dispatchEmail({ ...result, caseId, category });
      } catch {
        emailSource = "mcp_unavailable";
        return dispatchEmail({
          to: process.env.ALERT_TO_EMAIL || `${team}@brand-ops.local`, subject: title, body, caseId, category,
          receipt: { deliveryMode: "local_outbox", status: "failed", error: "MCP delivery unconfirmed. Check provider before retrying." },
        });
      }
    }
    emailSource = "local_mailer";
    return dispatchEmail({ to: process.env.ALERT_TO_EMAIL || `${team}@brand-ops.local`, subject: title, body, category });
  })() : null;
  const slackSent = await slack;
  const latest = loadStore();
  const saved = latest.alerts.find((item) => item.alertId === alert.alertId);
  if (saved) {
    saved.deliveredToSlack = slackSent;
    saved.emailId = email?.emailId ?? null;
    saved.deliveredToEmail = email?.status === "delivered";
    saveStore(latest);
  }
  appendAuditLog({
    event: "urgent_alert_dispatched", alertId: alert.alertId, caseId, targetChannel, priorityTier,
    followUpFor, emailSource, emailStatus: email?.status ?? "skipped", providerMessageId: email?.providerMessageId,
  });
  return saved ?? alert;
}
