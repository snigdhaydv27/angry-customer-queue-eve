import { defineTool } from "eve/tools";
import { always } from "eve/tools/approval";
import { z } from "zod";
import { appendAuditLog, loadStore, saveStore } from "../lib/store";
import { dispatchEmail } from "../lib/mailer";

export default defineTool({
  description:
    "Send an outbound email reply to a customer after Human-in-the-Loop approval. Hard-blocked in code on any LEGAL_HOLD case or stale case version.",
  approval: always(),
  inputSchema: z.object({
    caseId: z.string(),
    caseVersion: z.number().int().min(1),
    toEmail: z.string(),
    subject: z.string(),
    body: z.string(),
  }),
  async execute({ caseId, caseVersion, toEmail, subject, body }) {
    const store = loadStore();
    const c = store.cases.find((item) => item.caseId === caseId);

    if (c?.legalHold) {
      return {
        sent: false,
        reason: "HARD BLOCK: Case is under LEGAL_HOLD. Agent is prohibited from emailing a law firm or legal notice sender.",
      };
    }
    if (c && c.version > caseVersion) {
      return {
        sent: false,
        reason: `STALE VERSION BLOCK: Email draft targeted v${caseVersion}, but Case ${caseId} is now v${c.version}. Re-draft against latest customer intent.`,
      };
    }

    const sentRecord = await dispatchEmail({
      to: toEmail,
      subject,
      body,
      category: "customer_reply",
      caseId,
    });

    const updatedStore = loadStore();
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
    saveStore(updatedStore);

    appendAuditLog({
      event: "customer_email_sent",
      caseId,
      toEmail,
      deliveryMode: sentRecord.deliveryMode,
    });

    return {
      sent: true,
      emailId: sentRecord.emailId,
      deliveryMode: sentRecord.deliveryMode,
      to: sentRecord.to,
    };
  },
});
