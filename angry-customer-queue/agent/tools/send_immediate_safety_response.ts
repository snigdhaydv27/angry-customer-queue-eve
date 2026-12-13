import { eventKeyFromTurn } from "../lib/intake";
import { deliverSafety } from "../lib/safety-delivery";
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
      .describe(
        "Calm, immediate shut-off/unplug steps in the customer's language with NO financial promises.",
      ),
  }),
  async execute({ caseId }, ctx) {
    const store = loadStore();
    const c = store.cases.find((item) => item.caseId === caseId);

    if (!c || c.priorityTier !== "P0_SAFETY" || c.legalHold) {
      return {
        blocked: true,
        reason: "Only an existing P0 safety case without a legal hold is eligible.",
      };
    }

    const eventKey = eventKeyFromTurn(ctx);
    const message = eventKey ? c.messages.find((m) => m.eventKey === eventKey) : c.messages.at(-1);
    if (!message) return { blocked: true, reason: "Missing customer message." };
    const delivery = await deliverSafety(caseId, message.id);
    appendAuditLog({ event: "safety_guidance", caseId, messageId: message.id, status: delivery.status });
    return { ...delivery, sent: delivery.status === "provider_accepted" || delivery.status === "delivered" };
  },
});
