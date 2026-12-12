import { updateStore } from "./store";

import { safetyAdvice } from "./intake";

// Private chat adapters receive the durable customerReply in their webhook
// response. Safety email requires explicit operator approval.
export async function deliverSafety(caseId: string, messageId: string) {
  return updateStore((store) => {
    const c = store.cases.find((v) => v.caseId === caseId);
    const m = c?.messages.find((v) => v.id === messageId);
    if (!c || !m || !m.incident?.safety || c.legalHold || c.status === "closed" || m.audience !== "private")
      return { status: "ineligible" };
    const reply = safetyAdvice(m.text, c.trace.languageDetected);
    if (m.channel === "email") return { status: "needs_email_approval", reply };
    m.customerReply ??= reply;
    return { status: "available_to_channel", reply: m.customerReply };
  });
}
