import { randomUUID } from "node:crypto";
import { dispatchEmail, dispatchSlackWebhook } from "./mailer";
import { callStoreOps } from "./store-ops-client";
import { appendAuditLog, updateStore, type TeamAlert } from "./store";
import type { EmailReceipt } from "./email-transport.mts";

type AlertInput = Pick<
  TeamAlert,
  "caseId" | "targetChannel" | "priorityTier" | "title" | "body" | "incidentId" | "followUpFor"
> & {
  sendEmailNotification: boolean;
};

const inProgress = new Map<string, Promise<TeamAlert>>();

export async function escalate(input: AlertInput): Promise<TeamAlert> {
  const key =
    input.caseId &&
    `${input.caseId}/${input.priorityTier}/${input.targetChannel}/${input.followUpFor ?? input.incidentId ?? "initial"}`;
  if (!key) return deliver(input);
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
  const reservation = updateStore((store) => {
    const previous = dedupeKey ? store.alerts.find((item) => item.dedupeKey === dedupeKey) : undefined;
    const last = previous?.lastAttemptAt || previous?.createdAt;
    const receipt = previous?.emailId ? store.outbox.find((m) => m.emailId === previous.emailId) : undefined;
    const accepted =
      previous?.deliveredToSlack ||
      ["provider_accepted", "delivered"].includes(receipt?.status ?? "") ||
      (receipt?.status === "demo_outbox" && process.env.SUPPORT_DEMO_MODE === "1");
    if (
      previous &&
      (previous.acknowledgedAt ||
        accepted ||
        (previous.attempts ?? 0) >= 5 ||
        (last && Date.now() - Date.parse(last) < 60_000 * 2 ** Math.max(0, (previous.attempts ?? 1) - 1)))
    ) {
      return { alert: previous, send: false };
    }
    const alert: TeamAlert = previous ?? {
      alertId: "ALERT-" + randomUUID(),
      caseId,
      targetChannel,
      priorityTier,
      title,
      body,
      followUpFor,
      incidentId: input.incidentId,
      dedupeKey,
      createdAt: new Date().toISOString(),
      deliveredToSlack: false,
      deliveredToEmail: false,
    };
    alert.attempts = (alert.attempts ?? 0) + 1;
    alert.lastAttemptAt = new Date().toISOString();
    if (!previous) store.alerts.unshift(alert);
    return { alert, send: true };
  });
  const { alert } = reservation;
  if (!reservation.send) return alert;
  const slack = dispatchSlackWebhook(title, body, targetChannel);
  let emailSource = "skipped";
  const email = sendEmailNotification
    ? await (async () => {
        const team = targetChannel.slice(1);
        const category = targetChannel === "#product-digest" ? "daily_digest" : "team_alert";
        if (caseId) {
          try {
            const result = await callStoreOps<{
              to: string;
              subject: string;
              body: string;
              receipt: EmailReceipt;
            }>("send_internal_escalation", {
              caseId,
              team,
              incidentId: followUpFor ?? input.incidentId,
              followUp: Boolean(followUpFor),
            });
            emailSource = "store_ops_mcp";
            return dispatchEmail({ ...result, caseId, category });
          } catch {
            emailSource = "mcp_unavailable";
            return dispatchEmail({
              to: process.env.ALERT_TO_EMAIL || `${team}@brand-ops.local`,
              subject: title,
              body,
              caseId,
              category,
              receipt: {
                deliveryMode: "local_outbox",
                status: "failed",
                error: "MCP delivery unconfirmed. Check provider before retrying.",
              },
            });
          }
        }
        emailSource = "local_mailer";
        return dispatchEmail({
          to: process.env.ALERT_TO_EMAIL || `${team}@brand-ops.local`,
          subject: title,
          body,
          category,
        });
      })()
    : null;
  const slackSent = await slack;
  const saved = updateStore((latest) => {
    const item = latest.alerts.find((entry) => entry.alertId === alert.alertId);
    if (item) {
      item.deliveredToSlack ||= slackSent;
      item.emailId = email?.emailId ?? item.emailId;
      item.deliveredToEmail ||= email?.status === "delivered";
    }
    return item;
  });
  appendAuditLog({
    event: "urgent_alert_dispatched",
    alertId: alert.alertId,
    caseId,
    targetChannel,
    priorityTier,
    followUpFor,
    emailSource,
    emailStatus: email?.status ?? "skipped",
    providerMessageId: email?.providerMessageId,
  });
  return saved ?? alert;
}
