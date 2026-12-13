import { currentAction } from "../lib/intake";
import { defineTool } from "eve/tools";
import { operatorApproval, approver } from "../lib/operator";
import { z } from "zod";
import { appendAuditLog, readStore, loadStore, updateStore } from "../lib/store";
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

    if (c?.priorityTier === "P0_SAFETY" && !c.legalHold)
      return { sent: false, reason: "Use the existing critical email in Control Room Approvals." };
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
    const decidedBy = approver(store, ctx);
    if (!decidedBy) return { sent: false, reason: "Missing authorized decision." };
    const messageId = c.messages.at(-1)!.id;
    const actionId = "EMAIL-" + messageId;
    // The committed reservation is the dispatch boundary. Revalidate at provider handoff too.
    const reserved = updateStore(
      (state) => {
        const current = state.cases[0];
        if (
          !current ||
          current.version !== caseVersion ||
          !currentAction(current, ctx) ||
          state.pendingActions.some((a) => a.actionId === actionId && a.status !== "superseded")
        )
          return false;
        const action = {
          actionId,
          caseId,
          caseVersion,
          type: "customer_email" as const,
          channel: "email" as const,
          target: toEmail,
          draftContent: "Subject: " + subject + "\n\n" + body,
          status: "pending_approval" as const,
          createdAt: new Date().toISOString(),
          decidedAt: new Date().toISOString(),
          decidedBy,
        };
        state.pendingActions = state.pendingActions.filter((a) => a.actionId !== actionId);
        state.pendingActions.unshift(action);
        return true;
      },
      { caseId },
    );
    if (!reserved) return { sent: false, reason: "Changed case or duplicate dispatch." };
    const sentRecord = await dispatchEmail({
      canSend: () =>
        readStore(
          (s) => {
            const latest = s.cases[0];
            return (
              !!latest &&
              latest.version === caseVersion &&
              currentAction(latest, ctx) &&
              latest.messages.at(-1)?.id === messageId
            );
          },
          { caseId },
        ),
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
      const action = updatedStore.pendingActions.find((a) => a.actionId === actionId);
      if (action) {
        action.status = sentRecord.status === "failed" ? "superseded" : "approved";
        if (sentRecord.error) action.staleReason = sentRecord.error;
      }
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
