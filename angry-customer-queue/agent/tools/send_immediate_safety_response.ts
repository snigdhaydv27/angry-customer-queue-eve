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

    if (!c || c.priorityTier !== "P0_SAFETY" || c.legalHold) {
      return {
        blocked: true,
        reason: "Only an existing P0 safety case without a legal hold is eligible.",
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
      event: "immediate_safety_response_recorded",
      caseId,
      customerName,
    });

    return {
      sent: false,
      status: "demo_response_recorded",
      caseId,
      channel: c.messages[c.messages.length - 1]?.channel ?? "webchat",
      response: safetyInstructions,
    };
  },
});
