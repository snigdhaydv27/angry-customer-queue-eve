import { defineTool } from "eve/tools";
import { z } from "zod";
import { eventKeyFromTurn, findEvent } from "../lib/intake";
import { updateStore } from "../lib/store";

export default defineTool({
  description:
    "Prepare the customer-facing private webchat reply for the current simple troubleshooting case. The chat adapter confirms delivery.",
  inputSchema: z.object({
    steps: z
      .array(z.enum(["polarity", "lock", "display", "model"]))
      .min(1)
      .max(4),
  }),
  execute({ steps }, ctx) {
    const key = eventKeyFromTurn(ctx);
    return updateStore((store) => {
      const event = findEvent(store, key);
      if (
        !event ||
        !event.m.classified ||
        event.c.status === "closed" ||
        event.c.orderingConflict ||
        event.m.intakeStatus === "Human reviewed" ||
        event.c.messages.some((m) => m.eventKey && !m.classified) ||
        event.c.legalHold ||
        event.c.priorityTier !== "P3_SIMPLE_FIX" ||
        event.m.channel !== "webchat" ||
        event.c.messages.at(-1)?.id !== event.m.id
      )
        return { prepared: false };
      // Only reviewed, localized steps may cross the auto-reply boundary.
      const language = event.c.trace.languageDetected.toLowerCase();
      const index = /hinglish|hi-en/.test(language)
        ? 1
        : /hindi|^hi$/.test(language)
          ? 2
          : /tamil|^ta$/.test(language)
            ? 3
            : 0;
      const guide = {
        polarity: [
          "Check that the battery ends match the + and − marks.",
          "Battery ke + aur − marks check karein.",
          "बैटरी के + और − निशान मिलाएँ।",
          "பேட்டரியின் + மற்றும் − குறிகளைச் சரிபார்க்கவும்.",
        ],
        lock: [
          "Check for a lock icon and follow your model’s unlock instructions.",
          "Lock ka icon dikhe toh manual ke unlock steps dekhein.",
          "लॉक का चिह्न दिखे तो मैनुअल में अनलॉक के चरण देखें।",
          "பூட்டு குறியீடு இருந்தால் கையேட்டில் உள்ள திறக்கும் வழிமுறைகளைப் பார்க்கவும்.",
        ],
        display: [
          "What appears on the display when you press a button?",
          "Button dabane par display par kya dikhta hai?",
          "बटन दबाने पर स्क्रीन पर क्या दिखता है?",
          "பொத்தானை அழுத்தும்போது திரையில் என்ன தெரிகிறது?",
        ],
        model: [
          "If this continues, please share the model number here for a manual check.",
          "Agar abhi bhi dikkat hai, model number yahin share karein.",
          "दिक्कत जारी रहे तो मॉडल नंबर यहाँ साझा करें।",
          "சிக்கல் தொடர்ந்தால் மாடல் எண்ணை இங்கே பகிரவும்.",
        ],
      };
      const reply = [...new Set([...steps, "model" as const])].map((step) => guide[step][index]).join(" ");
      event.m.customerReply ??= reply;
      return { prepared: true, reply: event.m.customerReply };
    });
  },
});
