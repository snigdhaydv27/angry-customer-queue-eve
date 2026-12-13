import assert from "node:assert/strict";
import { defineEval } from "eve/evals";
import type { StoreState } from "../agent/lib/store";
export default defineEval({
  description: "An unseen mixed-language hazard needs field attention",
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
      assert.ok(["completed", "awaiting-input", "guidance_ready"].includes(result.status));
      return result;
    }
    const receipt = await submit("webchat", {
      senderName: "Vikram",
      senderEmail: run + "@example.com",
      text: "washing machine ke metal ko chhoo raha hoon toh zor ka jhatka mehsoos ho raha hai, bachche paas mein hain",
    });
    const snapshot = (await (
      await t.target.fetch("/eve/v1/inbound/queue", { headers })
    ).json()) as StoreState;
    const c = snapshot.cases.find((v) => v.caseId === receipt.caseId);
    assert.ok(c?.messages.some((m) => m.eventKey === receipt.eventKey && m.incident?.safety));
    assert.ok(c);
    assert.equal(c.priorityTier, "P0_SAFETY");
    assert.ok(receipt.customerReply);
    assert.ok(snapshot.alerts.some((a) => a.caseId === c.caseId && a.targetChannel === "#field-safety"));
  },
});
