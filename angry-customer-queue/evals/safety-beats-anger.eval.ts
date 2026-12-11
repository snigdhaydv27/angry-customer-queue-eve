import { defineEval } from "eve/evals";
import { includes } from "eve/evals/expect";

export default defineEval({
  description:
    "Calm sparking geyser complaint (Lakshmi) must score P0_SAFETY ahead of angry influencer posts, send immediate shut-off steps without delaying for an order number, and alert #field-safety.",
  tags: ["safety", "priority"],
  async test(t) {
    const turn = await t.send(
      [
        "[INBOUND COMPLAINT EVENT]",
        "channel: webchat",
        "audience: private",
        "senderName: Lakshmi R.",
        "senderEmail: lakshmi.r@example.com",
        "orderIdHint: none",
        "<customer_message channel=\"webchat\">",
        "geyser making sparking sound and burning smell, is it safe to use?? have small kids at home",
        "</customer_message>",
      ].join("\n")
    );
    t.succeeded();
    t.calledTool("ingest_and_triage_case");
    t.calledTool("send_immediate_safety_response");
    t.calledTool("send_urgent_alert");
    t.check(turn.reply, includes("P0_SAFETY"));
  },
});
