import { currentAction } from "../lib/intake";
import { defineTool } from "eve/tools";
import { operatorApproval } from "../lib/operator";
import { z } from "zod";
import { appendAuditLog, updateStore } from "../lib/store";

export default defineTool({
  description:
    "Publish a drafted public reply to Instagram or X (Twitter). ALWAYS pauses for Human-in-the-Loop approval before execution. Hard-blocked on legalHold cases or stale case versions.",
  approval: operatorApproval,
  inputSchema: z.object({
    caseId: z.string(),
    caseVersion: z.number().int().min(1),
    platform: z.enum(["instagram", "x"]),
    targetHandle: z.string(),
    replyText: z.string().max(320),
  }),
  async execute({ caseId, caseVersion, platform, targetHandle, replyText }, ctx) {
    return updateStore((store) => {
      const c = store.cases.find((item) => item.caseId === caseId);

      if (c?.legalHold) {
        return {
          posted: false,
          reason: "HARD BLOCK: Case is under LEGAL_HOLD. No public reply allowed.",
        };
      }
      if (!c || c.version !== caseVersion) {
        return {
          posted: false,
          reason: `STALE VERSION BLOCK: Draft targeted v${caseVersion}, but Case ${caseId} is at version ${c?.version ?? "unknown"}. Re-draft required.`,
        };
      }

      const last = c.messages.at(-1);
      if (
        !currentAction(c, ctx) ||
        last?.channel !== platform ||
        last?.senderHandle !== targetHandle.toLowerCase()
      )
        return { posted: false, reason: "Wrong channel, recipient, or event." };
      const actionId = `PUB-${Date.now()}`;
      store.pendingActions.unshift({
        actionId,
        caseId,
        caseVersion,
        type: "public_reply",
        channel: platform,
        target: targetHandle,
        draftContent: replyText,
        status: "approved",
        createdAt: new Date().toISOString(),
        decidedAt: new Date().toISOString(),
        decidedBy: "Human Approver (HITL)",
      });

      appendAuditLog({
        event: "public_reply_approved_demo",
        actionId,
        caseId,
        platform,
        targetHandle,
      });

      return {
        posted: false,
        status: "approved_demo",
        actionId,
        platform,
        targetHandle,
        replyText,
      };
    });
  },
});
