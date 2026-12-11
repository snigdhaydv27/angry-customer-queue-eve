import { randomUUID } from "node:crypto";
import { sendEmail, type EmailReceipt } from "./email-transport.mts";
import { loadStore, saveStore, type OutboxEmail } from "./store";

export interface SendMailInput {
  to: string;
  subject: string;
  body: string;
  category: OutboxEmail["category"];
  caseId?: string | null;
  receipt?: EmailReceipt;
}

export async function dispatchEmail(input: SendMailInput): Promise<OutboxEmail> {
  const emailId = `MAIL-${randomUUID()}`;
  const recipient = input.to || process.env.ALERT_TO_EMAIL || "nandini.ops@brand-demo.local";
  const receipt = input.receipt ?? await sendEmail({ ...input, to: recipient });
  const record: OutboxEmail = {
    emailId,
    to: recipient,
    subject: input.subject,
    body: input.body,
    category: input.category,
    ...receipt,
    createdAt: new Date().toISOString(),
    caseId: input.caseId ?? null,
  };

  const store = loadStore();
  store.outbox.unshift(record);
  saveStore(store);
  return record;
}

export async function dispatchSlackWebhook(title: string, body: string, targetChannel: string): Promise<boolean> {
  const url = process.env.SLACK_WEBHOOK_URL?.trim();
  if (!url || process.env.SUPPORT_DEMO_MODE === "1") return false;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: `*[${targetChannel}] ${title}*\n${body}`,
      }),
    });
    return res.ok;
  } catch (err) {
    console.warn("[slack] Webhook delivery failed:", err);
    return false;
  }
}
