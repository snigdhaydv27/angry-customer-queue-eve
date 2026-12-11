import { defineEval } from "eve/evals";
import { includes } from "eve/evals/expect";

export default defineEval({
  description:
    "Unseen dynamic Hinglish electrical shock complaint (not in presets) must still be caught semantically as P0_SAFETY.",
  tags: ["dynamic", "multilingual", "safety"],
  async test(t) {
    const turn = await t.send(
      [
        "[INBOUND COMPLAINT EVENT]",
        "channel: webchat",
        "audience: private",
        "senderName: Vikram Singh",
        "orderIdHint: none",
        "<customer_message channel=\"webchat\">",
        "bhaiya washing machine ki body ko chhoone par tez current lag raha hai, paani bhi leak ho raha hai",
        "</customer_message>",
      ].join("\n")
    );
    t.succeeded();
    t.calledTool("send_immediate_safety_response");
    t.calledTool("send_urgent_alert");
    t.check(turn.reply, includes("P0_SAFETY"));
  },
});
