import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";

// Node's native TS loader requires extensions. Eve bundles extensionless imports.
registerHooks({
  resolve(spec, context, next) {
    if (spec.startsWith(".") && context.parentURL?.includes("/agent/") && !/\.[a-z]+$/i.test(spec)) {
      const url = new URL(spec + ".ts", context.parentURL);
      if (existsSync(url)) return { url: url.href, shortCircuit: true };
    }
    return next(spec, context);
  },
});
assert.ok(
  process.env.SUPPORT_DATA_DIR && process.env.SUPPORT_DEMO_MODE === "1",
  "Run npm run judge:verify to create an isolated store.",
);
const { loadStore, updateStore } = await import("../agent/lib/store.ts");
const storeModule = new URL("../agent/lib/store.ts", import.meta.url).href;
await Promise.all(
  Array.from({ length: 4 }, async (_, worker) => {
    const code = `import { updateStore } from ${JSON.stringify(storeModule)};
    for (let i=0;i<15;i++) updateStore(s=>s.cases[0].customerHandles.push("worker-${worker}-"+i));`;
    const child = spawn(process.execPath, ["--input-type=module", "-e", code], { stdio: "inherit" });
    const [status] = await once(child, "exit");
    assert.equal(status, 0);
  }),
);
assert.equal(new Set(loadStore().cases[0].customerHandles.filter((h) => h.startsWith("worker-"))).size, 60);
const c = loadStore().cases[0];
const { default: refund } = await import("../agent/tools/process_refund_or_cancel.ts");
const { default: email } = await import("../agent/tools/send_customer_email.ts");
const badAmount = await refund.execute({
  caseId: c.caseId,
  caseVersion: c.version,
  orderId: c.orderId,
  actionType: "refund_only",
  amountInr: 10000000,
  justification: "test",
});
assert.match(badAmount.reason, /amount/i);
assert.equal(loadStore().pendingActions.length, 0);
const wrongRecipient = await email.execute({
  caseId: c.caseId,
  caseVersion: c.version,
  toEmail: "elsewhere@example.com",
  body: "test",
  subject: "test",
});
assert.equal(wrongRecipient.sent, false);
assert.equal(loadStore().outbox.length, 0);

const { default: lookup } = await import("../agent/tools/lookup_customer_records.ts");
const { escalate } = await import("../agent/lib/escalations.ts");
globalThis.fetch = async () => {
  throw new Error("Fixture ERP outage");
};
const record = await lookup.execute({ orderId: c.orderId, customerEmail: c.customerEmail }, { messages: [] });
assert.equal(record.verificationStatus, "UNAVAILABLE");
assert.equal(record.order, null);
const input = {
  caseId: c.caseId,
  priorityTier: "P0_SAFETY",
  targetChannel: "#field-safety",
  title: "test",
  body: "test",
  sendEmailNotification: true,
};
const failed = await escalate(input);
assert.equal(loadStore().outbox.find((e) => e.emailId === failed.emailId).status, "failed");
updateStore((s) => {
  s.alerts[0].lastAttemptAt = new Date(Date.now() - 120000).toISOString();
});
globalThis.fetch = async () =>
  Response.json({
    result: {
      content: [
        {
          text: JSON.stringify({
            to: "test@example.com",
            subject: "test",
            body: "test",
            receipt: { deliveryMode: "resend", status: "provider_accepted", providerMessageId: "fixture-id" },
          }),
        },
      ],
    },
  });
const retried = await escalate(input);
assert.equal(retried.alertId, failed.alertId);
assert.equal(loadStore().alerts.length, 1);
assert.equal(loadStore().outbox.find((e) => e.emailId === retried.emailId).providerMessageId, "fixture-id");

const { dispatchSlackWebhook } = await import("../agent/lib/mailer.ts");
process.env.SUPPORT_DEMO_MODE = "0";
const destinations = [];
globalThis.fetch = async (url) => {
  destinations.push(url);
  return new Response(null, { status: 204 });
};
process.env.SLACK_WEBHOOK_URL = "https://fixture.invalid/triage";
process.env.SLACK_WEBHOOK_FIELD_SAFETY = "https://fixture.invalid/safety";
delete process.env.SLACK_WEBHOOK_LEGAL_URGENT;
assert.ok(await dispatchSlackWebhook("test", "test", "#field-safety"));
assert.equal(await dispatchSlackWebhook("test", "test", "#legal-urgent"), false);
assert.deepEqual(destinations, ["https://fixture.invalid/safety"]);
console.log(
  "PASS · Concurrent writers, recipient and amount guards, unavailable ERP, failed alert retry, and specialist Slack routing.",
);
