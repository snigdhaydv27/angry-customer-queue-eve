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

process.env.SUPPORT_DEMO_MODE = "1";
const { recordIntake, alertUrgentCase, currentAction } = await import("../agent/lib/intake.ts");
const { changeCase } = await import("../agent/lib/workflow.ts");
const { acknowledgeAlert, authorized } = await import("../agent/lib/operator.ts");
const { intakeSignals, normalizeDefect } = await import("../agent/lib/signals.ts");
const { default: ingest } = await import("../agent/tools/ingest_and_triage_case.ts");

const { calculate } = await import("./fixtures/judge-scenarios.ts");
const ctx = (m) => ({
  messages: [{ role: "user", content: "[INBOUND COMPLAINT EVENT]\neventKey: " + m.eventKey + "\n" }],
});
const triage = async (m, changes = {}) => {
  const { input } = calculate(
    "channel: webchat\n<customer_message>\n" + m.text + "\n</customer_message>",
    "[]",
  );
  Object.assign(input.dimensions, changes);
  return ingest.execute(input, ctx(m));
};
const buyer = { senderName: "Synthetic person", senderEmail: "synthetic@example.com", threadId: "thread-A" };
const intake = (text, extras = {}) =>
  recordIntake("webchat", { ...buyer, text, ...extras }, crypto.randomUUID());
for (const text of ["No smoke or sparking.", "Smoke detector battery is dead."])
  assert.equal(intakeSignals(text).safety, false);
for (const text of ["The plug melted", "I feel a jolt", "Tingling when I touch the casing"])
  assert.equal(intakeSignals(text).safety, true);
const combined = recordIntake(
  "email",
  {
    senderName: "Example Law Firm",
    senderEmail: "counsel@example.com",
    text: "The machine emitted smoke",
    attachmentName: "claim.pdf",
  },
  crypto.randomUUID(),
);
assert.ok(combined.c.legalHold && !combined.m.customerReply);
const early = intake("The casing feels electrically charged");
const later = intake("Anyone there?");
assert.equal(early.c.caseId, later.c.caseId);
await triage(later.m);
assert.equal((await triage(early.m, { physicalSafety: "critical" })).superseded, true);
const incident = loadStore().cases.find((c) => c.caseId === early.c.caseId);
assert.equal(incident.priorityTier, "P0_SAFETY");
assert.equal(currentAction(incident, ctx(early.m)), false);
const alert = loadStore().alerts.find((a) => a.incidentId === early.m.id);
assert.ok(alert);
acknowledgeAlert(alert.alertId, "Reviewer");
const second = intake("Now it is sparking again.");
const [escalated] = await alertUrgentCase(second.c, second.m);
assert.ok(escalated.alertId !== alert.alertId && !escalated.acknowledgedAt);
assert.equal((await alertUrgentCase(second.c, second.m))[0].alertId, escalated.alertId);
const separate = intake("My refrigerator delivery is late.", { threadId: undefined });
assert.notEqual(separate.c.caseId, second.c.caseId);
const newer = intake("Cancel the order and refund me.", { threadId: "orders" });
const delayed = intake("Can you give me an update?", {
  threadId: "orders",
  occurredAt: new Date(Date.now() - 50000).toISOString(),
});
assert.equal(delayed.c.messages.at(-1).id, newer.m.id);
const pathEvent = { text: "Status", senderEmail: "recover@example.com" };
const saved = recordIntake("email", pathEvent, "delivery");
updateStore(
  (s) =>
    (s.cases.find((v) => v.caseId === saved.c.caseId).messages[0].handoffAt = new Date(
      Date.now() - 120000,
    ).toISOString()),
);
const retry = recordIntake("email", pathEvent, "delivery");
assert.equal(retry.duplicate, false);
assert.equal(retry.m.id, saved.m.id);
const separateId = separate.c.caseId;
for (const [action, version, value] of [
  ["claim", 1],
  ["transfer", 1, "Reviewer"],
  ["resolve", 1, "Handled"],
  ["reopen", 2],
]) {
  const res = changeCase(separateId, "Reviewer", { action, version, value });
  assert.equal(res.status, 200);
}
const ig = recordIntake(
  "instagram",
  { senderHandle: "@buyer", text: "My parcel is late" },
  crypto.randomUUID(),
);
assert.equal(
  changeCase(separateId, "Reviewer", { action: "merge", version: 3, value: ig.c.caseId, otherVersion: 1 })
    .status,
  200,
);
assert.equal(loadStore().cases.find((v) => v.caseId === separateId).messages.length, 2);
assert.equal(normalizeDefect("burnt_smell"), normalizeDefect("burning odor"));
const claim = recordIntake(
  "email",
  { senderEmail: "mohit.jain@example.com", text: "Kindly refund the amount" },
  crypto.randomUUID(),
);
const mohit = loadStore().orders.find((o) => o.customerEmail === "mohit.jain@example.com");
globalThis.fetch = async () => Response.json({ result: { content: [{ text: JSON.stringify(mohit) }] } });
assert.equal((await lookup.execute({}, ctx(claim.m))).verificationStatus, "CONFLICT_DETECTED");
process.env.SUPPORT_OPERATOR_KEYS = JSON.stringify({ Support: "key-one", Finance: "key-two" });
process.env.SUPPORT_OPERATOR_ROLES = JSON.stringify({ Finance: "finance" });
process.env.SUPPORT_ADAPTER_KEY = "key-three";
const allowed = (key, role) =>
  authorized(new Request("http://localhost", { headers: { "x-support-operator": key } }), null, role);
assert.ok(
  allowed("key-three", "intake") && !allowed("key-three", "finance") && !allowed("key-three", "read"),
);
assert.ok(allowed("key-two", "finance") && !allowed("key-one", "review") && !allowed("key-two", "admin"));
const { pacedFetch } = await import("../agent/lib/request-budget.ts");
let calls = 0;
globalThis.fetch = async () => {
  calls++;
  return new Response(null, { status: 429 });
};
assert.equal((await pacedFetch("https://fixture.invalid")).status, 429);
await assert.rejects(pacedFetch("https://fixture.invalid"), /cooldown/);
assert.equal(calls, 1);
console.log(
  "PASS · Delayed hazards, fresh incidents, legal silence, ordering, recovery, lifecycle, verified links, conflicts, roles and quota cooldown.",
);
