import { defineEval } from "eve/evals";

export default defineEval({
  description:
    "Sunita's Hinglish AC remote question should classify as P3_SIMPLE_FIX and receive direct Hinglish troubleshooting steps without escalating as urgent.",
  tags: ["self-service", "multilingual"],
  async test(t) {
    await t.send(
      [
        "[INBOUND COMPLAINT EVENT]",
        "channel: webchat",
        "audience: private",
        "senderName: Sunita",
        "<customer_message channel=\"webchat\">",
        "bhaiya AC ka remote kaam nahi kar raha, battery daali phir bhi",
        "</customer_message>",
      ].join("\n")
    );
    t.succeeded();
    t.calledTool("ingest_and_triage_case");
    t.notCalledTool("process_refund_or_cancel");
    t.notCalledTool("post_public_reply");
  },
});
