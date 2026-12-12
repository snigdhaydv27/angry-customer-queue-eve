import { currentAction } from "../lib/intake";
import { defineTool } from "eve/tools";
import { operatorApproval } from "../lib/operator";
import { z } from "zod";
import { appendAuditLog, loadStore, updateStore } from "../lib/store";
import { dispatchEmail } from "../lib/mailer";

export default defineTool({
  description:
    "Send an outbound email reply to a customer after Human-in-the-Loop approval. Hard-blocked in code on any LEGAL_HOLD case or stale case version.",
  approval: operatorApproval,
  inputSchema: z.object({
    caseId: z.string(),
    caseVersion: z.number().int().min(1),
    toEmail: z.email(),
    subject: z.string(),
    body: z.string(),
  }),
  async execute({ caseId, caseVersion, toEmail, subject, body }, ctx) {
    const store = loadStore();
    const c = store.cases.find((item) => item.caseId === caseId);

    if (c?.legalHold) {
      return {
        sent: false,
        reason:
          "HARD BLOCK: Case is under LEGAL_HOLD. Agent is prohibited from emailing a law firm or legal notice sender.",
      };
    }
    if (!c || c.version !== caseVersion) {
      return {
        sent: false,
        reason: `STALE VERSION BLOCK: Email draft targeted v${caseVersion}, but Case ${caseId} is at version ${c?.version ?? "unknown"}. Re-draft against latest customer intent.`,
      };
    }

    if (!c.customerEmail || c.customerEmail.toLowerCase() !== toEmail.trim().toLowerCase()) {
      return { sent: false, reason: "Recipient must match the customer on this case." };
    }
    if (!currentAction(c, ctx)) return { sent: false, reason: "Superseded event or closed case." };
    const sentRecord = await dispatchEmail({
      to: toEmail,
      subject,
      body,
      category: "customer_reply",
      idempotencyKey: "reply/" + caseId + "/" + caseVersion + "/" + c.messages.at(-1)?.id,
      caseVersion,
      messageId: c.messages.at(-1)?.id,
      caseId,
    });

    updateStore((updatedStore) => {
      updatedStore.pendingActions.unshift({
        actionId: `EMAIL-${Date.now()}`,
        caseId,
        caseVersion,
        type: "customer_email",
        channel: "email",
        target: toEmail,
        draftContent: `Subject: ${subject}\n\n${body}`,
        status: "approved",
        createdAt: new Date().toISOString(),
        decidedAt: new Date().toISOString(),
        decidedBy: "Human Approver (HITL)",
      });
    });

    appendAuditLog({
      event: "customer_email_dispatch_recorded",
      caseId,
      toEmail,
      deliveryMode: sentRecord.deliveryMode,
    });

    return {
      sent: sentRecord.status === "provider_accepted" || sentRecord.status === "delivered",
      status: sentRecord.status,
      emailId: sentRecord.emailId,
      deliveryMode: sentRecord.deliveryMode,
      to: sentRecord.to,
    };
  },
});
