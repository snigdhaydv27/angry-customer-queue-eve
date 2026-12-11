import { defineTool } from "eve/tools";
import { z } from "zod";
import { appendAuditLog, loadStore } from "../lib/store";

export default defineTool({
  description:
    "Fast-path (<5 min) non-promissory safety containment response ONLY for verified P0 physical safety hazards (e.g. sparking geyser, electric shock, burning smell). Hard-blocked on legalHold cases and forbids refund/replacement promises.",
  inputSchema: z.object({
    caseId: z.string(),
    customerName: z.string(),
    safetyInstructions: z
      .string()
      .describe("Calm, immediate shut-off/unplug steps in the customer's language with NO financial promises."),
  }),
  async execute({ caseId, customerName, safetyInstructions }) {
    const store = loadStore();
    const c = store.cases.find((item) => item.caseId === caseId);

    if (c?.legalHold) {
      return {
        blocked: true,
        reason: "HARD BLOCK: Case is under LEGAL_HOLD. Zero outbound contact permitted.",
      };
    }

    const forbiddenPromise = /\b(free replacement|guaranteed refund|compensat|we will refund)\b/i;
    if (forbiddenPromise.test(safetyInstructions)) {
      return {
        blocked: true,
        reason:
          "GUARDRAIL BLOCK: Immediate safety message must be strictly non-promissory (no refund/replacement promises without human approval). Rephrase to containment steps only.",
      };
    }

    appendAuditLog({
      event: "immediate_safety_response_sent",
      caseId,
      customerName,
    });

    return {
      sent: true,
      caseId,
      deliveredChannel: c?.messages[c.messages.length - 1]?.channel ?? "webchat",
      messageSent: safetyInstructions,
      note: "Delivered immediately under P0_SAFETY_BYPASS (<5 min SLA). Field Safety team alerted.",
    };
  },
});
