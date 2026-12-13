import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";

// Node's native TS loader requires extensions. Eve bundles extensionless imports.
registerHooks({
  resolve(spec, context, next) {
    if (spec.startsWith(".") && context.parentURL?.includes("/agent/") && (spec.endsWith(".js") || !/\.[a-z]+$/i.test(spec))) {
      const url = new URL(spec.replace(/\.js$/, "") + ".ts", context.parentURL);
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
assert.equal(record.verificationStatus, "BLOCKED");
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
function mockMcp(output) {
  return async (_, init) => {
    const { id, method } = JSON.parse(init.body);
    if (method === "notifications/initialized") return new Response(null, { status: 202 });
    const result =
      method === "initialize"
        ? {
            protocolVersion: "2025-03-26",
            capabilities: { tools: {} },
            serverInfo: { name: "fixture", version: "1" },
          }
        : { content: [{ type: "text", text: JSON.stringify(output) }] };
    return Response.json({ jsonrpc: "2.0", id, result });
  };
}
globalThis.fetch = mockMcp({
  to: "test@example.com",
  subject: "test",
  body: "test",
  receipt: { deliveryMode: "resend", status: "provider_accepted", providerMessageId: "fixture-id" },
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
const early = intake("The casing feels electrically charged", { orderId: "incident-A" });
const later = intake("Anyone there?", { orderId: "incident-A" });
assert.equal(early.c.caseId, later.c.caseId);
await triage(later.m);
assert.equal((await triage(early.m, { physicalSafety: "critical" })).superseded, true);
const incident = loadStore().cases.find((c) => c.caseId === early.c.caseId);
assert.equal(incident.priorityTier, "P0_SAFETY");
assert.equal(currentAction(incident, ctx(early.m)), false);
const alert = loadStore().alerts.find((a) => a.incidentId === early.m.id);
assert.ok(alert);
acknowledgeAlert(alert.alertId, "Reviewer");
const second = intake("Now it is sparking again.", { orderId: "incident-A" });
const [escalated] = await alertUrgentCase(second.c, second.m);
assert.ok(escalated.alertId !== alert.alertId && !escalated.acknowledgedAt);
assert.equal((await alertUrgentCase(second.c, second.m))[0].alertId, escalated.alertId);
const separate = intake("My refrigerator delivery is late.", { threadId: undefined });
assert.notEqual(separate.c.caseId, second.c.caseId);
const newer = intake("Cancel the order and refund me.", { threadId: "orders", orderId: "delayed-A" });
const delayed = intake("Can you give me an update?", {
  threadId: "orders", orderId: "delayed-A",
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
await triage(separate.m);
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
  409,
);
assert.equal(loadStore().cases.find((v) => v.caseId === separateId).messages.length, 1);
assert.equal(normalizeDefect("burnt_smell"), normalizeDefect("burning odor"));
const claim = recordIntake(
  "email",
  { senderEmail: "mohit.jain@example.com", text: "Kindly refund the amount" },
  crypto.randomUUID(),
);
const mohit = loadStore().orders.find((o) => o.customerEmail === "mohit.jain@example.com");
globalThis.fetch = mockMcp(mohit);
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
const { inboundSchema } = await import("../agent/lib/intake.ts");
const { languageOf, cancellationRequested } = await import("../agent/lib/signals.ts");
const { computeDeterministicPriority: priority } = await import("../agent/lib/priority.ts");
const { safePublicReply } = await import("../agent/tools/post_public_reply.ts");
for (const phrase of [
  "Flames are coming out of the oven",
  "My geyser is leaking boiling water",
  "I smell LPG near the stove",
  "The remote battery is swollen and the buttons don't work",
  "No smoke, only flames",
  "gave me a shock when I touched the tap",
  "geyser blast ho gaya",
  "geyser is shocking my kids",
  "gas smell",
  "short circuit, MCB tripping",
  "geyser pe se dhuan nikal raha hai",
  "remote dead, my kid got a shock last week",
  "It doesn't spark but the socket is smoking",
  "chhoone par jhatka laga",
])
  assert.equal(intakeSignals(phrase).safety, true, phrase);
for (const phrase of ["it doesn't spark", "your prices are on fire", "I don't see any smoke"])
  assert.equal(intakeSignals(phrase).safety, false, phrase);
assert.equal(intakeSignals("Late order", "Advocate Ramesh").legal, false);
const mixed = intake("I'll consult my advocate. Geyser is sparking", { threadId: "mixed" });
assert.ok(mixed.m.customerReply && !mixed.c.legalHold);
assert.equal((await triage(mixed.m, { physicalSafety: "possible" })).priorityTier, "P0_SAFETY");
assert.equal(loadStore().cases.find((v) => v.caseId === mixed.c.caseId).subScore, 1000);
assert.equal(
  changeCase(
    mixed.c.caseId,
    "Reviewer",
    { action: "dismiss", value: "Confirmed metaphor", version: 1, messageId: mixed.m.id },
    true,
  ).status,
  200,
);
assert.equal(loadStore().cases.find((v) => v.caseId === mixed.c.caseId).priorityTier, "P2_STANDARD");
const publicHazard = recordIntake("x", { text: "Gas smell", senderHandle: "@buyer" }, crypto.randomUUID());
assert.ok(
  publicHazard.m.safetyDraft && safePublicReply(publicHazard.m.safetyDraft) && !publicHazard.m.customerReply,
);
for (const bad of [
  "DM about refund",
  "DM us #123",
  "DM us ₹20",
  "DM our technician",
  "DM us, our fault",
  "DM" + "x".repeat(300),
])
  assert.equal(safePublicReply(bad), false);
assert.equal(inboundSchema.safeParse({ text: "ok", senderName: "Eve\nchannel: x" }).success, false);
assert.equal(languageOf("Remote", "Hindi (Romanized)"), "hinglish");
assert.equal(languageOf("remote kaam nahi kar raha", "other"), "hinglish");
assert.equal(cancellationRequested("Do not cancel"), false);
assert.equal(cancellationRequested("Order cancelled on the 3rd."), false);
const { financialIntent, simpleRemote } = await import("../agent/lib/signals.ts");
assert.equal(simpleRemote("My remote battery is swollen and the buttons don't work"), false);
assert.equal(intakeSignals("I am shocked by your service").safety, false);
assert.equal(intakeSignals("There's no legal notice, but the heater is smoking").legal, false);
assert.ok(intakeSignals("The technician asked for ₹500 extra for fitting").fraud);
assert.ok(intakeSignals("The installer replaced my part with a used one").fraud);
for (const text of [
  "How do I check the cancellation policy?",
  "My cancellation was rejected",
  "Where is my refund?",
  "I already received my refund",
  "Refund status?",
  "Can I cancel without a refund?",
  "Don't cancel it, just tell me the refund policy.",
]) {
  const intent = financialIntent(text);
  assert.ok(!intent.cancel && !intent.refund, text);
}
assert.deepEqual(
  [financialIntent("Cancel without a refund").cancel, financialIntent("Cancel without a refund").refund],
  [true, false],
);
const anonymous = (text) =>
  recordIntake("webchat", { threadId: "unique-anonymous", text }, crypto.randomUUID());
assert.notEqual(anonymous("Remote problem").c.caseId, anonymous("Any suggestions?").c.caseId);
const strictIntake = (extra) => recordIntake("webchat", {
  text: "Any update?", threadId: "strict", senderEmail: "strict@example.com", ...extra,
}, crypto.randomUUID()).c.caseId;
const strictCase = strictIntake({ orderId: "T-1" });
assert.notEqual(strictCase, strictIntake({}));
assert.notEqual(strictCase, strictIntake({ orderId: "T-2" }));
assert.notEqual(strictCase, strictIntake({ orderId: "T-1", senderEmail: "other@example.com" }));
assert.notEqual(strictCase, strictIntake({ orderId: "T-1", senderEmail: undefined }));
assert.notEqual(strictCase, strictIntake({ orderId: "T-1", text: "Order #T-2 is late" }));
assert.equal(strictCase, strictIntake({ orderId: "#T-1", senderEmail: "STRICT@example.com" }));
const socialCase = () => recordIntake("x", {
  senderHandle: "same", orderId: "T-1", text: "Any update?",
}, crypto.randomUUID()).c.caseId;
assert.notEqual(socialCase(), socialCase());
const pair = intake("heater sparking", { threadId: "two", orderId: "heater-2" });
const another = intake("also smoke", { threadId: "two", orderId: "heater-2" });
await triage(pair.m);
await triage(another.m);
assert.equal(
  changeCase(
    pair.c.caseId,
    "Reviewer",
    { action: "dismiss", messageId: another.m.id, value: "Second report corrected", version: 2 },
    true,
  ).status,
  200,
);
assert.equal(loadStore().cases.find((v) => v.caseId === pair.c.caseId).priorityTier, "P0_SAFETY");
assert.equal(
  changeCase(pair.c.caseId, "Other", { action: "transfer", value: "Other", version: 3 }).status,
  409,
);
assert.equal(
  changeCase(pair.c.caseId, "Other", { action: "resolve", value: "Closed", version: 3 }).status,
  409,
);
const firstOrder = intake("Update my order", { threadId: "pure-cancel", orderId: "cancel-A" });
await triage(firstOrder.m);
const cancel = intake("Cancel it", { threadId: "pure-cancel", orderId: "cancel-A" });
const flipped = await triage(cancel.m);
assert.equal(flipped.activeIntent, "cancel_order");
assert.ok(flipped.guardrailsApplied.includes("STALE_DRAFT_INVALIDATED"));
const base = {
  channel: "instagram",
  messageCount: 1,
  dimensions: {
    physicalSafety: "none",
    legalRegulatory: "none",
    staffFraudMisconduct: "none",
    publicPrRisk: "viral",
    financialOrStateConflict: false,
    simpleSelfService: false,
    suspectedQueueGaming: true,
  },
};
assert.equal(priority(base).priorityTier, "P2_STANDARD");
assert.equal(priority({ ...base, followers: 12000 }).priorityTier, "P1_PR_VIRAL");
assert.ok(
  priority({ ...base, dimensions: { ...base.dimensions, physicalSafety: "possible" } }).subScore >
    priority({ ...base, dimensions: { ...base.dimensions, legalRegulatory: "formal_notice" } }).subScore,
);
const fake = recordIntake(
  "x",
  { senderHandle: "fake", followers: 10000000, likes: 5000, text: "Unhappy" },
  crypto.randomUUID(),
);
assert.equal((await triage(fake.m, { publicPrRisk: "viral" })).priorityTier, "P2_STANDARD");
const sameBuyer = { senderEmail: " New@example.com ", threadId: undefined };
const hot = intake("Geyser is sparking", sameBuyer);
assert.notEqual(hot.c.caseId, intake("Geyser delivery is late", sameBuyer).c.caseId);
const request = (origin, content) =>
  new Request("http://localhost/inbound/reset", {
    method: "POST",
    headers: {
      origin,
      "x-support-operator": "key-one",
      "content-type": content,
    },
  });
assert.equal(
  authorized(request("http://elsewhere.invalid", "application/json"), "127.0.0.1", "intake"),
  false,
);
assert.equal(authorized(request("http://localhost", "text/plain"), "127.0.0.1", "intake"), false);
delete process.env.SUPPORT_OPERATOR_KEYS;
delete process.env.SUPPORT_ADAPTER_KEY;
delete process.env.SUPPORT_OPERATOR_KEY;
assert.equal(authorized(request("http://localhost", "application/json"), "127.0.0.1", "admin"), false);
process.env.SUPPORT_OPERATOR_KEY = "key-one";
assert.equal(allowed("key-one", "finance"), false);
assert.equal(allowed("key-one", "admin"), false);
console.log(
  "PASS · Hazard variants, public privacy, cancellation, language, identity, reach and authorization.",
);
const financeCase = recordIntake(
  "email",
  { text: "Cancel my order and refund me", senderEmail: c.customerEmail, orderId: c.orderId },
  crypto.randomUUID(),
);
const financeCtx = {
  ...ctx(financeCase.m),
  session: { id: "finance-session" },
  callId: "finance-call",
  toolName: "process_refund_or_cancel",
};
const originalOrder = loadStore().orders.find((o) => o.orderId === c.orderId);
updateStore((s) => {
  const record = s.cases.find((v) => v.caseId === financeCase.c.caseId);
  const message = record.messages.at(-1);
  message.classified = true;
  message.verification = { status: "VERIFIED_MATCH", orderId: c.orderId, summary: "Matched" };
  record.activeIntent = "cancel_refund";
  record.owner = "Finance";
  s.approvalRequests.push({
    interactionId: "finance",
    sessionId: financeCtx.session.id,
    callId: financeCtx.callId,
    tool: financeCtx.toolName,
    decision: "approve",
    decidedBy: "Finance",
    caseId: record.caseId,
    caseVersion: record.version,
  });
});
const money = {
  caseId: financeCase.c.caseId,
  caseVersion: financeCase.c.version,
  orderId: c.orderId,
  actionType: "cancel_and_refund",
  amountInr: originalOrder.amountInr,
  justification: "Customer request",
};
assert.match((await refund.execute(money, financeCtx)).reason, /independent/i);
updateStore((s) => {
  s.cases.find((v) => v.caseId === money.caseId).owner = "Support";
});
assert.equal((await refund.execute(money, financeCtx)).status, "approved_demo");
assert.deepEqual(
  loadStore().orders.find((o) => o.orderId === c.orderId),
  originalOrder,
);
assert.match((await refund.execute(money, financeCtx)).reason, /already exists/i);
console.log("PASS · Independent finance review, duplicate decision protection and unchanged order evidence.");
const { listWork, dispatchWork, importOrder } = await import("../agent/lib/bridge.ts");
const adapterUrl = "http://localhost/dispatch";
const adapterHeaders = { authorization: "Bearer test-local-bridge" };
const work = (operation) =>
  new Request(adapterUrl, {
    method: "POST",
    headers: adapterHeaders,
    body: JSON.stringify({ operation, reference: "fixture-ref" }),
  });
assert.equal(listWork(new Request(adapterUrl, { headers: adapterHeaders })).status, 403);
process.env.SUPPORT_DEMO_MODE = "0";
process.env.SUPPORT_DISPATCH_KEY = "test-local-bridge";
const id = updateStore((s) => {
  const a = s.pendingActions[0];
  a.external = { state: "ready" };
  return a.actionId;
});
assert.equal(listWork(new Request(adapterUrl)).status, 403);
assert.deepEqual(await listWork(new Request(adapterUrl, { headers: adapterHeaders })).json(), []);
process.env.SUPPORT_RECORDS_KEY = "fixture-records";
const snapshot = {
  ...originalOrder,
  recordVersion: 1,
  refund: originalOrder.refund ?? {
    status: "none",
    amountInr: 0,
    processedDate: null,
    utr: null,
    method: null,
    note: "",
  },
};
const submit = () =>
  importOrder(
    new Request(adapterUrl, {
      method: "POST",
      headers: { authorization: "Bearer fixture-records" },
      body: JSON.stringify(snapshot),
    }),
  );
assert.equal((await submit()).status, 204);
assert.equal((await submit()).status, 409);
updateStore((s) => {
  const a = s.pendingActions[0];
  assert.equal(a.status, "superseded");
  a.status = "approved";
  a.recordVersion = 1;
});
assert.deepEqual(await listWork(new Request(adapterUrl, { headers: adapterHeaders })).json(), [id]);
assert.equal((await (await dispatchWork(work("claim"), id)).json()).type, "finance_review_only");
assert.equal((await dispatchWork(work("claim"), id)).status, 409);
assert.equal((await dispatchWork(work("completed"), id)).status, 200);
assert.equal((await dispatchWork(work("completed"), id)).status, 200);
process.env.SUPPORT_DEMO_MODE = "1";
delete process.env.SUPPORT_DISPATCH_KEY;
console.log("PASS · Adapter authentication, single claim and idempotent completion.");
const { pacedFetch, modelLane } = await import("../agent/lib/request-budget.ts");
const started = [];
process.env.SUPPORT_MODEL_RPM = "600";
globalThis.fetch = async (url) => {
  started.push(url);
  return Response.json({});
};
const ticket = (lane) => modelLane.run(lane, () => pacedFetch("https://fixture.invalid/" + lane));
await ticket("routine");
await Promise.all([ticket("routine"), ticket("review"), ticket("urgent")]);
assert.deepEqual(
  started.map((x) => x.split("/").at(-1)),
  ["routine", "urgent", "review", "routine"],
);
const { readStore } = await import("../agent/lib/store.ts");
for (let i = 0; i < 40; i++)
  recordIntake(
    "email",
    { text: "Where is my order?", senderEmail: "buyer" + i + "@example.com" },
    "load-" + i,
  );
const lateHazard = recordIntake("webchat", { text: "Geyser blast ho gaya" }, "load-hazard");
assert.ok(lateHazard.m.customerReply && lateHazard.c.tierRank === 0);
assert.equal(
  readStore((s) => s.cases.length, { tokens: ["event:" + lateHazard.m.eventKey] }),
  1,
);
const { default: sweep } = await import("../agent/schedules/sla-sweep.ts");
const age = new Date(Date.now() - 3 * 3600000).toISOString();
const [breach, owned, answered, recent] = [0, 1, 2, 3].map(
  (i) =>
    recordIntake(
      "email",
      { text: "Where is my order?", senderEmail: "buyer" + i + "@example.com" },
      "load-" + i,
    ).c.caseId,
);
updateStore((s) => {
  for (const c of s.cases.filter((v) => [breach, owned, answered, recent].includes(v.caseId))) {
    c.createdAt = age;
    if (c.caseId !== recent) c.messages.at(-1).receivedAt = age;
    if (c.caseId === owned) c.owner = "Reviewer";
    if (c.caseId === answered) c.messages.at(-1).deliveredAt = age;
  }
});
await sweep.run();
await sweep.run();
const sweeps = loadStore().alerts.filter((a) => a.sweepKeys);
assert.equal(sweeps.length, 1);
assert.ok(sweeps[0].body.includes(breach));
assert.ok(sweeps[0].body.includes(owned));
for (const id of [answered, recent]) assert.ok(!sweeps[0].body.includes(id));
console.log("PASS · Model priority lanes, forty-message backlog, indexed replay and SLA deduplication.");
const { default: ackSweep } = await import("../agent/schedules/p0-acknowledgement.ts");
const misconduct = intake("The technician asked for extra cash for installation", {
  threadId: "fraud-follow-up",
});
await ackSweep.run();
const specialist = loadStore().alerts.find(
  (a) => a.incidentId === misconduct.m.id && a.targetChannel === "#fraud-ops",
);
assert.ok(specialist);
updateStore((s) => {
  s.alerts.find((a) => a.alertId === specialist.alertId).createdAt = age;
});
await ackSweep.run();
await ackSweep.run();
assert.equal(
  loadStore().alerts.filter(
    (a) => a.followUpFor === specialist.alertId && a.targetChannel === "#duty-manager",
  ).length,
  1,
);
console.log("PASS - Unacknowledged fraud alert reaches duty manager once.");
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

// Public preview replays only the current tab's operations in a fresh fictional store.
const beforePreview=JSON.stringify(loadStore());
process.env.VERCEL="1";
for (const key of ["SUPPORT_OPERATOR_KEYS","SUPPORT_OPERATOR_KEY","SUPPORT_ADAPTER_KEY"])delete process.env[key];
const {previewRequest}=await import("../agent/lib/public-preview.ts");
const preview=(events)=>previewRequest(new Request("https://demo.invalid/preview/session",{method:"POST",headers:{"x-queue-preview":"1"},body:JSON.stringify(events)}));
const demoEvent=(path,body)=>({path,body:{sourceEventId:crypto.randomUUID(),...body},at:new Date().toISOString()});
const samples=[demoEvent("x",{text:"Your installation guy asked me for ₹500 extra cash for fitting",senderHandle:"@techwithsam"}),demoEvent("email",{text:"Kindly refund my order",senderEmail:"mohit.jain@example.com"}),demoEvent("webchat",{text:"My geyser is sparking"})];
const snapshotPreview=await (await preview(samples)).json();
assert.ok(snapshotPreview.result.customerReply);
{
  const safety = demoEvent("email", {senderEmail:"test@example.com", text:"My geyser is sparking", orderId:"P0-5"});
  const start = (await (await preview([safety])).json()).queue;
  const draft = start.approvals.find(a=>a.tool==="critical_customer_email");
  assert.ok(draft.review.body.includes("stop using"));
  assert.equal(start.outbox.length, 0);
  const review = decision => demoEvent("approvals/critical-email/" + draft.interactionId, {
    decision, draftVersion:1, subject:"Updated subject", body:"Reviewed safety reply",
  });
  const approved = (await (await preview([safety,review("approve")])).json()).queue;
  assert.equal(approved.outbox.length,1);
  assert.equal(approved.outbox[0].body,"Reviewed safety reply");
  assert.equal(approved.outbox[0].status,"demo_outbox");
  assert.equal((await (await preview([safety,review("deny")])).json()).queue.outbox.length,0);
  const follow = demoEvent("email",{senderEmail:"test@example.com",orderId:"P0-5",text:"Any update?"});
  assert.equal((await preview([safety,follow,review("approve")])).status,409);
  const blocked = [demoEvent("email",{senderEmail:"legal@example.com",text:"Legal notice. My geyser is sparking."}),
    demoEvent("webchat",{text:"The heater is sparking"}),demoEvent("x",{senderHandle:"test",text:"My geyser is sparking"})];
  const criticalQueue = (await (await preview(blocked)).json()).queue;
  assert.ok(!criticalQueue.approvals.some(a=>a.tool==="critical_customer_email"));
  const legalDraft = criticalQueue.approvals.find(a=>a.review.toEmail==="legal-urgent@brand-ops.local");
  assert.equal(legalDraft.tool,"critical_team_email");
  assert.ok(criticalQueue.approvals.some(a=>a.review.toEmail==="field-safety@brand-ops.local"));
  const legalApproval = demoEvent("approvals/critical-email/" + legalDraft.interactionId, {
    decision:"approve",draftVersion:1,subject:"Internal review",body:"Edited internal follow-up",toEmail:"legal@example.com",
  });
  const delivered = (await (await preview([...blocked, legalApproval])).json()).queue;
  assert.equal(delivered.outbox.length,1);
  assert.equal(delivered.outbox[0].category,"team_alert");
  assert.equal(delivered.outbox[0].to,legalDraft.review.toEmail);
  const {renderControlRoomHtml}=await import("../agent/lib/dashboard-html.ts");
  const html=renderControlRoomHtml(true,false,true);
  const renderOutbox = new Function("data","document","esc",
    html.slice(html.indexOf("function emailCard("),html.indexOf('document.addEventListener("click",e=>{',html.indexOf("function emailCard(")))+
    html.slice(html.indexOf("    const approvals = data.approvals;"),html.indexOf("    const access=data.approvalAccess")));
  const list = {};
  const show = queue => { renderOutbox(queue,{getElementById:()=>list},String);return list.innerHTML; };
  assert.match(show(start),/Review &amp; edit email/);
  assert.match(show(criticalQueue),/Legal review requested/);
  assert.match(show(criticalQueue),/Awaiting approval/);
  assert.doesNotMatch(show(delivered),/Legal review requested/);
  assert.match(show(delivered),/Edited internal follow-up/);
  const renderApprovals = new Function("data","document","esc","$",
    html.slice(html.indexOf("function emailCard("),html.indexOf('document.addEventListener("click",e=>{',html.indexOf("function emailCard(")))+
    html.slice(html.indexOf("    const approvals = data.approvals;"),html.indexOf("    revision=data.revision;")));
  const elements = {}, element = id => elements[id] ??= {};
  const finance = {caseId:"CASE-1003",caseVersion:1,tool:"process_refund_or_cancel",review:{orderId:"87904"}};
  const simulate = (requests, access=approved.approvalAccess) => {
    const data={...approved, cases:[...approved.cases,{caseId:finance.caseId,version:1,status:"open"}],
      approvals:requests, approvalAccess:access};
    renderApprovals(data,{getElementById:element},String,element);
    assert.equal(element("approvalCount").textContent,element("pendingTotal").textContent);
    return element("approvalCount").textContent;
  };
  assert.equal(simulate([finance,...approved.approvals]),0);
  assert.match(element("approvalsList").innerHTML,/No approvals pending for you/);
  assert.match(element("approvalsList").innerHTML,/Named finance reviewer required/);
  assert.doesNotMatch(element("approvalsList").innerHTML,/data-decision=/);
  assert.equal(simulate([finance,...start.approvals]),1);
  assert.equal(simulate([finance],{actor:"Finance",finance:true}),1);
  assert.match(element("approvalsList").innerHTML,/data-decision="approve"/);
  assert.equal(simulate([{...finance,caseVersion:2}],{finance:true}),0);
  assert.equal(simulate([{...finance,decision:"approve"}],{finance:true}),0);
  console.log("PASS - Both counters match actionable approvals and exclude finance-only demo requests.");
  console.log("PASS - Editable drafts in Email outbox and internal-only legal follow-up.");
  console.log("PASS - Critical email preview, denial, stale approvals and legal hold.");
}
for(const tier of ["P0_SAFETY","P1_FRAUD","P2_CONFLICT"])assert.ok(snapshotPreview.queue.cases.some(c=>c.priorityTier===tier),tier);
assert.equal((await (await preview([])).json()).queue.cases.length,1);
const testOrder = demoEvent("orders", {
  orderId: "#TEST-42", customerName: "Asha Das", customerEmail: "Asha@example.com",
});
const buyerComplaint = {
  senderName: "asha  DAS", senderEmail: "asha@example.com", text: "Order #TEST-42 is late.",
};
const testEvents = [
  testOrder,
  demoEvent("email", buyerComplaint),
  demoEvent("webchat", { ...buyerComplaint, senderName: "Different Person" }),
  demoEvent("email", { ...buyerComplaint, senderEmail: "other@example.com" }),
  demoEvent("x", { ...buyerComplaint, senderHandle: "@asha" }),
  demoEvent("email", { ...buyerComplaint, text: "Order #UNKNOWN-5 is late." }),
];
const replay = await (await preview(testEvents)).json();
const tested = testEvents.slice(1).map(e =>
  replay.queue.cases.find(c => c.messages.some(m => m.id === e.body.sourceEventId)),
);
assert.equal(tested[0].orderId, "TEST-42");
assert.equal(tested[0].trace.recordVerification, "VERIFIED_MATCH");
assert.equal(tested[0].messages.length, 1);
for (const item of tested.slice(1)) assert.equal(item.orderId, null);
for (const item of tested.slice(1, 3)) assert.match(item.trace.recordSummary, /identity mismatch/i);
assert.match(tested[3].trace.recordSummary, /private customer email/i);
assert.match(tested[4].trace.recordSummary, /no unique order/i);
assert.equal((await preview([testOrder, testOrder])).status, 409);
{
const sameBuyer = demoEvent("webchat", {
  ...buyerComplaint, senderEmail: "ASHA@example.com", orderId: "#TEST-42", threadId: "another-thread",
  text: "Please send my invoice.",
});
const grouped = await (await preview([...testEvents, sameBuyer])).json();
assert.equal(grouped.result.caseId, tested[0].caseId);
assert.equal(grouped.result.autoMergeReason, "Same order ID and email");
const combined = grouped.queue.cases.find(c => c.caseId === grouped.result.caseId);
assert.equal(combined.messages.length, 2);
assert.equal(combined.trace.identityLinkStatus, "AUTO_MERGED");
const manual = (other, extra) => demoEvent("cases/" + tested[0].caseId + "/change", {
  action: "merge", version: tested[0].version, value: other.caseId, otherVersion: other.version, ...extra,
});
const forceMerge = { force: true };
assert.equal((await preview([...testEvents, manual(tested[2], {})])).status, 409);
assert.equal((await preview([...testEvents, manual(tested[4], forceMerge)])).status, 409);
const forced = await (await preview([...testEvents, manual(tested[2], forceMerge)])).json();
const kept = forced.queue.cases.find(c => c.caseId === tested[0].caseId);
assert.equal(kept.messages.length, 2);
assert.equal(kept.customerEmail, "asha@example.com");
assert.equal(kept.trace.identityLinkStatus, "FORCE_MERGED");
assert.equal(kept.history.at(-1).note, "Force-merged " + tested[2].caseId);
assert.equal(forced.queue.cases.find(c => c.caseId === tested[2].caseId).status, "closed");
}
for (const orderId of ["12345", undefined, "99999"]) {
  const rohan = {senderName: "Rohan", text: "Please help with delivery."};
  const events = [
    demoEvent("orders", {orderId: "12345", customerName: "Rohan", customerEmail: "rohan@example.com"}),
    demoEvent("email", {...rohan, senderEmail: "rohan@example.com", orderId: "12345"}),
    demoEvent("webchat", {...rohan, senderEmail: "alternate@example.com", orderId}),
  ];
  const cases = (await (await preview(events)).json()).queue.cases;
  const buyer = cases.find(c => c.orderId === "12345");
  const extra = cases.find(c => c.customerEmail === "alternate@example.com");
  for (const [from, to] of [[extra, buyer], [buyer, extra]]) {
    const response = await preview([...events, demoEvent("cases/" + from.caseId + "/change", {
      action: "merge", force: true, version: from.version, value: to.caseId, otherVersion: to.version,
    })]);
    if (orderId === "99999") {
      assert.equal(response.status, 409);
      continue;
    }
    assert.equal(response.status, 200);
    const after = (await response.json()).queue.cases;
    const survivor = after.find(c => c.caseId === buyer.caseId);
    assert.equal(survivor.messages.length, 2);
    assert.equal(survivor.customerEmail, "rohan@example.com");
    assert.equal(survivor.orderId, "12345");
    assert.equal(after.find(c => c.caseId === extra.caseId).resolution, "Merged into " + buyer.caseId);
  }
}
console.log("PASS - Force merge keeps the registered buyer from either direction.");
console.log("PASS - Automatic order grouping and reviewed force merge preserve buyer identity.");
{
  const { renderControlRoomHtml } = await import("../agent/lib/dashboard-html.ts");
  const html = renderControlRoomHtml(true, false, true);
  assert.ok(html.includes('onclick="resetDemo()"') && !html.includes('mergeProof'));
  const requestSource = html.slice(html.indexOf("let demoEvents="), html.indexOf("const pendingViews="));
  const request = new Function("fetch", "publicPreview", "location", requestSource + "return dashboardRequest;")(
    (_, options) => preview(JSON.parse(options.body)), true, { href: "https://demo.invalid/" },
  );
  const save = () => request("/eve/v1/inbound/orders", {body: JSON.stringify(testOrder.body)});
  assert.equal((await save()).status, 200);
  assert.equal((await save()).status, 409);
  assert.equal((await request("/eve/v1/inbound/reset")).status, 200);
  assert.equal((await save()).status, 200);
}
assert.equal(JSON.stringify(loadStore()),beforePreview);
process.env.SUPPORT_OPERATOR_KEY="team-only";
assert.equal((await preview(samples)).status,403);
console.log("PASS - Public preview triage, isolation and team lock.");
