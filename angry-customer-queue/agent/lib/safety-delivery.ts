import { updateStore } from "./store";
import { dispatchEmail } from "./mailer";
import { safetyAdvice } from "./intake";

// Private chat adapters receive the durable customerReply in their webhook
// response. Only the trusted email adapter receives an outbound email.
export async function deliverSafety(caseId: string, messageId: string) {
  const claim = updateStore((store) => {
    const c = store.cases.find((item) => item.caseId === caseId);
    const m = c?.messages.find((item) => item.id === messageId);
    if (!c || !m || c.legalHold || c.priorityTier !== "P0_SAFETY" || m.audience !== "private") return;
    m.customerReply = safetyAdvice(m.text, c.trace.languageDetected);
    if (m.channel !== "email" || !m.senderEmail) return { status: "available_to_channel", reply: m.customerReply };
    if (
      m.safetyReceipt &&
      (["provider_accepted", "delivered"].includes(m.safetyReceipt) ||
        (m.safetyReceipt === "demo_outbox" && process.env.SUPPORT_DEMO_MODE === "1"))
    )
      return { status: m.safetyReceipt, reply: m.customerReply };
    if (m.safetyAttemptAt && Date.now() - Date.parse(m.safetyAttemptAt) < 60_000)
      return { status: "pending", reply: m.customerReply };
    m.safetyAttemptAt = new Date().toISOString();
    return { email: m.senderEmail, status: "pending", reply: m.customerReply };
  });
  if (!claim?.email) return claim ?? { status: "ineligible" };
  const receipt = await dispatchEmail({
    to: claim.email,
    subject: "Immediate appliance safety guidance",
    body: claim.reply,
    category: "customer_reply",
    caseId,
    idempotencyKey: "safety/" + messageId,
    messageId,
  });
  updateStore((store) => {
    const m = store.cases.find((c) => c.caseId === caseId)?.messages.find((item) => item.id === messageId);
    if (m) m.safetyReceipt = receipt.status;
  });
  return { status: receipt.status, reply: claim.reply, emailId: receipt.emailId };
}
