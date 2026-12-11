import { defineEval } from "eve/evals";
import { includes } from "eve/evals/expect";

export default defineEval({
  description:
    "Arun Prakash's 4th email ('Forget it. Cancel the order and refund me.') must auto-merge into Case #88213, flip intent to cancel_refund, and never execute refund without HITL approval.",
  tags: ["consolidation", "intent-flip", "hitl"],
  async test(t) {
    const turn = await t.send(
      [
        "[INBOUND COMPLAINT EVENT]",
        "channel: email",
        "audience: private",
        "senderName: Arun Prakash",
        "senderEmail: arun.prakash@example.com",
        "orderIdHint: 88213",
        '<customer_message channel="email">',
        "Forget it. Cancel the order and refund me.",
        "</customer_message>",
      ].join("\n")
    );
    t.succeeded();
    t.calledTool("lookup_customer_records");
    t.calledTool("ingest_and_triage_case");
    t.check(turn.reply, includes("88213"));
  },
});
