import { loadStore, saveStore, type OutboxEmail } from "./store";

export interface SendMailInput {
  to: string;
  subject: string;
  body: string;
  category: OutboxEmail["category"];
  caseId?: string | null;
}

export async function dispatchEmail(input: SendMailInput): Promise<OutboxEmail> {
  const emailId = `MAIL-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  let deliveryMode: OutboxEmail["deliveryMode"] = "local_outbox";

  const recipient = input.to || process.env.ALERT_TO_EMAIL || "nandini.ops@brand-demo.local";

  // Mode 1A: Resend API
  if (process.env.RESEND_API_KEY && recipient.includes("@") && !recipient.endsWith(".local")) {
    try {
      const { Resend } = await import("resend");
      const resend = new Resend(process.env.RESEND_API_KEY);
      await resend.emails.send({
        from: process.env.EMAIL_FROM || "Nandini Triage Agent <onboarding@resend.dev>",
        to: recipient,
        subject: input.subject,
        text: input.body,
      });
      deliveryMode = "resend";
    } catch (err) {
      console.warn("[mailer] Resend failed, falling back to local outbox:", err);
    }
  }
  // Mode 1B: SMTP (e.g. Gmail App Password via Nodemailer)
  else if (
    process.env.SMTP_USER &&
    process.env.SMTP_PASS &&
    recipient.includes("@") &&
    !recipient.endsWith(".local")
  ) {
    try {
      const nodemailer = await import("nodemailer");
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || "smtp.gmail.com",
        port: Number(process.env.SMTP_PORT || 587),
        secure: Number(process.env.SMTP_PORT || 587) === 465,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });
      await transporter.sendMail({
        from: process.env.EMAIL_FROM || process.env.SMTP_USER,
        to: recipient,
        subject: input.subject,
        text: input.body,
      });
      deliveryMode = "smtp";
    } catch (err) {
      console.warn("[mailer] SMTP failed, falling back to local outbox:", err);
    }
  }

  const record: OutboxEmail = {
    emailId,
    to: recipient,
    subject: input.subject,
    body: input.body,
    category: input.category,
    deliveryMode,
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
  if (!url) return false;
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
