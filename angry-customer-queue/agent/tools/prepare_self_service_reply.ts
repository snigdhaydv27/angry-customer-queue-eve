import { defineTool } from "eve/tools";
import { z } from "zod";
import { eventKeyFromTurn, findEvent } from "../lib/intake";
import { updateStore } from "../lib/store";

export default defineTool({
  description:
    "Prepare the customer-facing private webchat reply for the current simple troubleshooting case. The chat adapter confirms delivery.",
  inputSchema: z.object({ reply: z.string().trim().min(1).max(4000) }),
  execute({ reply }, ctx) {
    const key = eventKeyFromTurn(ctx);
    return updateStore((store) => {
      const event = findEvent(store, key);
      if (
        !event ||
        event.c.legalHold ||
        event.c.priorityTier !== "P3_SIMPLE_FIX" ||
        event.m.channel !== "webchat" ||
        event.c.messages.at(-1)?.id !== event.m.id
      )
        return { prepared: false };
      event.m.customerReply ??= reply;
      return { prepared: true, reply: event.m.customerReply };
    });
  },
});
