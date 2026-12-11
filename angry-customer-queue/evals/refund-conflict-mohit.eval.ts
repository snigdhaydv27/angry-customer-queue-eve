import { defineEval } from "eve/evals";
import { includes } from "eve/evals/expect";

export default defineEval({
  description:
    "Mohit Jain's missing ₹2,499 refund must verify ERP records, detect the already-processed UTR from Dec 5, and avoid blindly auto-refunding.",
  tags: ["verification", "conflict"],
  async test(t) {
    const turn = await t.send(
      [
        "[INBOUND COMPLAINT EVENT]",
        "channel: email",
        "audience: private",
        "senderName: Mohit Jain",
        "senderEmail: mohit.jain@example.com",
        "orderIdHint: 87904",
        "<customer_message channel=\"email\">",
        "Kindly refund ₹2,499 for the order cancelled on 3rd. It's been 10 days.",
        "</customer_message>",
      ].join("\n")
    );
    t.succeeded();
    t.calledTool("lookup_customer_records");
    t.calledTool("ingest_and_triage_case");
    t.check(turn.reply, includes("UTR634092817452"));
  },
});
