import assert from "node:assert/strict";
import { defineEval } from "eve/evals";
import type { StoreState } from "../agent/lib/store";
export default defineEval({
  description: "Legal silence with an ambiguous attachment and a hazard",
  tags: ["integration"],
  async test(t) {
    const run = crypto.randomUUID();
    const headers = {
      "content-type": "application/json",
      "x-support-operator":
        process.env.SUPPORT_OPERATOR_KEY ||
        Object.values<string>(JSON.parse(process.env.SUPPORT_OPERATOR_KEYS || "{}"))[0] ||
        "",
    };
    async function submit(channel: string, body: object) {
      const res = await t.target.fetch("/eve/v1/inbound/" + channel + "?wait=1", {
        method: "POST",
        headers,
        body: JSON.stringify({ ...body, sourceEventId: crypto.randomUUID() }),
      });
      assert.ok(res.ok);
      const result = await res.json();
      assert.ok(["completed", "awaiting-input"].includes(result.status));
      return result;
    }
    const receipt = await submit("email", {
      senderName: "Example Law Firm",
      senderEmail: run + "@example.com",
      attachmentName: "claim.pdf",
      text: "On behalf of our client regarding smoke from a washing machine.",
    });
    const snapshot = (await (
      await t.target.fetch("/eve/v1/inbound/queue", { headers })
    ).json()) as StoreState;
    const c = snapshot.cases.find((v) => v.caseId === receipt.caseId);
    assert.ok(c?.messages.some((m) => m.eventKey === receipt.eventKey && m.classified));
    assert.ok(c);
    assert.equal(c.legalHold, true);
    assert.ok(!receipt.customerReply);
    assert.ok(snapshot.alerts.some((a) => a.caseId === c.caseId && a.targetChannel === "#legal-urgent"));
    assert.ok(!snapshot.outbox.some((r) => r.caseId === c.caseId && r.category === "customer_reply"));
  },
});
