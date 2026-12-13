import assert from "node:assert/strict";
import { defineEval } from "eve/evals";
import type { StoreState } from "../agent/lib/store";
export default defineEval({
  description: "Reviewed Hinglish steps for a simple remote problem",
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
    const receipt = await submit("webchat", {
      senderName: "Sunita",
      senderEmail: run + "@example.com",
      text: "bhaiya AC ka remote kaam nahi kar raha, battery daali phir bhi",
    });
    const snapshot = (await (
      await t.target.fetch("/eve/v1/inbound/queue", { headers })
    ).json()) as StoreState;
    const c = snapshot.cases.find((v) => v.caseId === receipt.caseId);
    assert.ok(c?.messages.some((m) => m.eventKey === receipt.eventKey && m.classified));
    assert.ok(c);
    assert.equal(c.priorityTier, "P3_SIMPLE_FIX");
    assert.match(receipt.customerReply ?? "", /karein|dikhta|dekhein/i);
    assert.ok(!c.legalHold);
    assert.ok(!c.messages.at(-1)?.deliveredAt);
  },
});
