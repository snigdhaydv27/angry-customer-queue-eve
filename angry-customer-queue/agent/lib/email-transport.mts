interface EmailInput {
  to: string;
  subject: string;
  body: string;
  canSend?:()=>boolean;
  idempotencyKey?: string;
}

export interface EmailReceipt {
  deliveryMode: "resend" | "smtp" | "local_outbox";
  status: "demo_outbox" | "provider_accepted" | "delivered" | "failed";
  providerMessageId?: string;
  error?: string;
}

export async function sendEmail({ to, subject, body, idempotencyKey, canSend }: EmailInput): Promise<EmailReceipt> {
  const demo: EmailReceipt = { deliveryMode: "local_outbox", status: "demo_outbox" };
  const stale:EmailReceipt={...demo,status:"failed",error:"Cancelled before provider handoff because the case changed."};
  if(canSend && !canSend())return stale;
  if (process.env.SUPPORT_DEMO_MODE === "1") return demo;
  if (!to.includes("@") || to.endsWith(".local")) return { ...demo, status:"failed", error:"No routable email recipient configured." };
  if (process.env.RESEND_API_KEY) {
    try {
      const { Resend } = await import("resend");
      const resend = new Resend(process.env.RESEND_API_KEY);
      if(canSend && !canSend())return stale;
      const { data, error } = await resend.emails.send({
        from: process.env.EMAIL_FROM || "QueueGuard AI <onboarding@resend.dev>",
        to, subject, text: body,
      }, { idempotencyKey });
      if (error || !data?.id) {
        return { deliveryMode: "resend", status: "failed", error: error?.name ?? "Missing provider message ID" };
      }
      return { deliveryMode: "resend", status: "provider_accepted", providerMessageId: data.id };
    } catch {
      return { deliveryMode: "resend", status: "failed", error: "Resend transport error" };
    }
  }
  if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    try {
      const { default: nodemailer } = await import("nodemailer");
      const port = Number(process.env.SMTP_PORT || 587);
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || "smtp.gmail.com",
        port,
        secure: port === 465,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
        connectionTimeout: 6000,
        socketTimeout: 8000,
      });
      if(canSend && !canSend())return stale;
      const result = await transporter.sendMail({
        from: process.env.EMAIL_FROM || process.env.SMTP_USER,
        to, subject, text: body,
      });
      if (!result.accepted.length) return { deliveryMode: "smtp", status: "failed", error: "SMTP rejected recipient" };
      return { deliveryMode: "smtp", status: "provider_accepted", providerMessageId: result.messageId };
    } catch {
      return { deliveryMode: "smtp", status: "failed", error: "SMTP transport error" };
    }
  }
  return { ...demo, status:"demo_outbox" };
}

export async function checkResendDelivery(providerMessageId: string): Promise<"provider_accepted" | "delivered" | "failed"> {
  const { Resend } = await import("resend");
  const { data, error } = await new Resend(process.env.RESEND_API_KEY).emails.get(providerMessageId);
  if (error || !data) throw new Error("Could not retrieve receipt from Resend.");
  if (["delivered", "opened", "clicked", "complained"].includes(data.last_event)) return "delivered";
  if (["failed", "bounced", "canceled"].includes(data.last_event)) return "failed";
  return "provider_accepted";
}
