import { exportEnabled } from "../lib/bridge";
import { currentAction, publicSafetyDraft } from "../lib/intake";
import { defineTool } from "eve/tools";
import { operatorApproval, approver } from "../lib/operator";
import { z } from "zod";
import { appendAuditLog, updateStore } from "../lib/store";

// Approved text is immutable. Select a localized template rather than accepting free-form PII.
const templates = [
  "Please send us a direct message so we can help.",
  "Sorry this has been frustrating. Please DM us so we can look into this privately.",
  "Please DM us so we can review this privately.",
  "Kripya humein DM karein taaki hum aapki madad kar sakein.",
  "कृपया हमें निजी संदेश भेजें ताकि हम आपकी मदद कर सकें।",
  "உங்களுக்கு உதவ எங்களுக்குத் தனிப்பட்ட செய்தி அனுப்பவும்.",
  publicSafetyDraft,
] as const;
export default defineTool({
  description:
    "Record human approval for a drafted public reply to Instagram or X (Twitter). ALWAYS pauses for Human-in-the-Loop approval before execution. Hard-blocked on legalHold cases or stale case versions.",
  approval: operatorApproval,
  inputSchema: z.object({
    caseId: z.string(),
    caseVersion: z.number().int().min(1),
    platform: z.enum(["instagram", "x"]),
    targetHandle: z.string(),
    replyText: z.enum(templates),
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
        !last.sourceId ||
        !last.senderHandle ||
        last.senderHandle.replace(/^@/, "") !== targetHandle.trim().toLowerCase().replace(/^@/, "")
      )
        return { posted: false, reason: "Wrong channel, recipient, or event." };
      const decidedBy = approver(store, ctx);
      if (
        !decidedBy ||
        !safePublicReply(replyText) ||
        Boolean(last.incident?.safety) !== (replyText === publicSafetyDraft)
      )
        return { posted: false, reason: "Authorized, neutral private-message redirect required." };
      if (
        store.pendingActions.some(
          (a) =>
            a.type === "public_reply" &&
            a.sourceId === last.sourceId &&
            a.channel === platform &&
            a.status === "approved",
        )
      )
        return { posted: false, reason: "Already approved for this post." };
      const actionId = `PUB-${crypto.randomUUID()}`;
      store.pendingActions.unshift({
        actionId,
        caseId,
        caseVersion,
        type: "public_reply",
        channel: platform,
        target: targetHandle,
        sourceId: last.sourceId,
        draftContent: replyText,
        external: exportEnabled() ? { state: "ready" } : undefined,
        status: "approved",
        createdAt: new Date().toISOString(),
        decidedAt: new Date().toISOString(),
        decidedBy,
      });

      appendAuditLog({
        event: "public_reply_approved",
        actionId,
        caseId,
        platform,
        targetHandle,
      });

      return {
        posted: false,
        status: exportEnabled()
          ? "awaiting_adapter"
          : process.env.SUPPORT_DEMO_MODE === "0"
            ? "approved_recorded"
            : "approved_demo",
        actionId,
        platform,
        targetHandle,
        replyText,
      };
    });
  },
});

export function safePublicReply(text: string) {
  return templates.some((template) => template === text) && text.length <= 280;
}
