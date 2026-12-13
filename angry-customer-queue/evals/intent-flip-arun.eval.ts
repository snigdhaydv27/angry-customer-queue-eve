import assert from "node:assert/strict";
import { defineEval } from "eve/evals";
import type { StoreState } from "../agent/lib/store";
export default defineEval({
  description: "Orderless follow-up changes the active intent on one case",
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
    const first = await submit("email", {
      senderName: "Arun",
      senderEmail: "arun.prakash@example.com",
      orderId: "88213",
      threadId: run,
      text: "Where is my order #88213?",
    });
    const receipt = await submit("email", {
      senderName: "Arun",
      senderEmail: "arun.prakash@example.com",
      threadId: run,
      orderId: "88213",
      text: "Forget it. Cancel the order and refund me.",
    });
    const snapshot = (await (
      await t.target.fetch("/eve/v1/inbound/queue", { headers })
    ).json()) as StoreState;
    const c = snapshot.cases.find((v) => v.caseId === receipt.caseId);
    assert.ok(c?.messages.some((m) => m.eventKey === receipt.eventKey && m.classified));
    assert.ok(c);
    assert.equal(first.caseId, c.caseId);
    assert.equal(c.activeIntent, "cancel_refund");
    assert.ok(c.messages.length >= 2);
    assert.ok(!snapshot.pendingActions.some((x) => x.caseId === c.caseId && x.type === "refund_or_cancel"));
  },
});
