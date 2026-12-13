import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

const live = process.argv.includes("--gemini");
if (live) process.loadEnvFile(".env.local");
const project = process.cwd();
const runs = path.resolve(project, ".eve", "judge-runs");
mkdirSync(runs, { recursive: true });
const sandbox = mkdtempSync(path.join(runs, "run-"));
const children = [];
const localDemo = process.argv.includes("--local-demo");
const operatorKey = randomUUID();
let logs = "";

async function freePort() {
  const probe = net.createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

function start(args, env) {
  const child = spawn(process.execPath, args, { cwd: sandbox, env, stdio: ["ignore", "pipe", "pipe"] });
  children.push(child);
  for (const stream of [child.stdout, child.stderr])
    stream.on("data", (chunk) => {
      logs += chunk.toString();
    });
  child.on("error", (error) => {
    logs += error.message;
  });
}

async function until(read, predicate, message, timeout = 20_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await read();
    if (predicate(value)) return value;
    await delay(250);
  }
  assert.fail(message);
}

try {
  for (const item of ["agent", "mcp-server", "package.json", "tsconfig.json"]) {
    cpSync(path.join(project, item), path.join(sandbox, item), { recursive: true });
  }
  if (!live) {
    // Replace the provider only inside the disposable test checkout.
    cpSync(path.join(project, "scripts", "fixtures"), path.join(sandbox, "agent", "lib"), {
      recursive: true,
    });
    writeFileSync(
      path.join(sandbox, "agent/lib/model.ts"),
      'export {judgeModel as supportModel} from "./judge-model"; export const useDirectGoogle=true;',
    );
    const checks = spawnSync(process.execPath, [path.join(project, "scripts", "verify-invariants.mjs")], {
      env: { ...process.env, SUPPORT_DATA_DIR: path.join(sandbox, "invariant-data"), SUPPORT_DEMO_MODE: "1" },
      stdio: "inherit",
    });
    assert.equal(checks.status, 0, "Store and delivery checks failed.");
  }
  const evePort = await freePort();
  const mcpPort = await freePort();
  const data = path.join(sandbox, "support-data");
  const env = {
    ...process.env,
    SUPPORT_DEMO_MODE: "1",
    SUPPORT_ADAPTER_KEY: "",
    SUPPORT_DATA_DIR: data,
    SUPPORT_OPERATOR_KEY: "",
    SUPPORT_OPERATOR_NAME: "Judge operator",
    SUPPORT_LOCAL_DEMO_TOKEN: localDemo ? operatorKey : "",
    SUPPORT_OPERATOR_KEYS: localDemo ? "" : JSON.stringify({ "Judge operator": operatorKey }),
    SUPPORT_OPERATOR_ROLES: JSON.stringify({ "Judge operator": "admin" }),
    STORE_OPS_KEY: randomUUID(),
    MCP_PORT: String(mcpPort),
    STORE_OPS_MCP_URL: "http://127.0.0.1:" + mcpPort + "/mcp",
  };
  const origin = "http://127.0.0.1:" + evePort;
  const inbound = origin + "/eve/v1/inbound/";
  const operatorHeaders = { "content-type": "application/json", "x-support-operator": operatorKey };
  const send = async (channel, input) => {
    const response = await fetch(inbound + channel + "?wait=1", {
      method: "POST",
      headers: { ...operatorHeaders, "content-type": "application/json" },
      body: JSON.stringify({ sourceEventId: randomUUID(), ...input }),
      signal: AbortSignal.timeout(live ? 100000 : 35000),
    });
    assert.ok(response.ok, await response.clone().text());
    const receipt = await response.json();
    assert.notEqual(receipt.status, "failed", JSON.stringify(receipt));
    return receipt;
  };
  const queue = () =>
    fetch(inbound + "queue", { headers: operatorHeaders }).then((response) => response.json());
  const approvals = () =>
    fetch(inbound + "approvals", { headers: operatorHeaders }).then((response) => response.json());
  const action = (route, body) =>
    fetch(inbound + route, {
      method: "POST",
      headers: { ...operatorHeaders, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
  start(["mcp-server/server.mjs"], env);
  start(
    [
      path.join(project, "node_modules", "eve", "bin", "eve.js"),
      "dev",
      "--no-ui",
      "--no-default-extensions",
      "--host",
      "127.0.0.1",
      "--port",
      String(evePort),
    ],
    env,
  );
  await until(
    () =>
      fetch(inbound + "dashboard", { headers: operatorHeaders, signal: AbortSignal.timeout(1500) })
        .then((res) => res.ok)
        .catch(() => false),
    Boolean,
    "Eve did not start.",
    60_000,
  );

  const page = await fetch(inbound + "dashboard");
  const dashboard = await page.text();
  assert.equal((await fetch(env.STORE_OPS_MCP_URL, { method: "POST" })).status, 401);
  if (localDemo) {
    assert.ok(!dashboard.includes(operatorKey) && !dashboard.includes('id="operatorKey"'));
    const cookie = page.headers.get("set-cookie");
    assert.ok(cookie?.includes("HttpOnly"));
    operatorHeaders.cookie = cookie.split(";")[0];
    operatorHeaders["x-support-operator"] = "local-demo";
    const headers = { ...operatorHeaders, "sec-fetch-site": "same-origin" };
    assert.ok(dashboard.includes('onclick="resetDemo()"'));
    assert.ok(dashboard.includes('data-view="orders"'));
    const localOrder = { orderId: "DEMO-17", customerName: "Demo Buyer", customerEmail: "demo@example.com" };
    assert.equal((await action("orders", localOrder)).status, 200);
    assert.equal((await action("orders", localOrder)).status, 409);
    assert.equal((await action("reset")).status, 200);
    assert.equal((await action("orders", localOrder)).status, 200);
    assert.equal((await action("orders", { ...localOrder, orderId: "87904" })).status, 409);
    assert.equal((await fetch(inbound + "queue", { headers })).status, 200);
    assert.equal((await fetch(inbound + "approvals", { headers })).status, 200);
    assert.equal(
      (await fetch(inbound + "queue", { headers: { ...headers, "x-forwarded-for": "192.0.2.1" } })).status,
      403,
    );
    console.log("PASS · Local demo opens the queue and approvals without sign-in.");
  } else {
    assert.ok(!dashboard.includes(operatorKey) && dashboard.includes('id="operatorKey"'));
  }
  const changes = async (since = -1) =>
    fetch(inbound + "changes?since=" + since, { headers: operatorHeaders });
  const firstPage = await (await changes()).json();
  assert.ok(firstPage.reset && firstPage.cases.length);
  assert.equal((await changes(firstPage.revision)).status, 204);
  assert.equal((await fetch(inbound + "dispatch", { headers: operatorHeaders })).status, 403);
  for (const label of ["QueueGuard AI", "Support Control Room", "Urgency over anger. Risk over arrival time.", "Support Lead"]) {
    assert.ok(dashboard.includes(label), "Missing dashboard label " + label);
  }
  assert.ok(!dashboard.includes("Nandini"));
  const script = dashboard.match(/<script>([\s\S]*)<\/script>/)?.[1];
  assert.ok(script);
  const lookupSource = script.slice(script.indexOf("function mergeTarget("),script.indexOf("function openMerge("));
  const lookup = new Function(lookupSource + "return mergeTarget;")();
  const sample = (caseId,orderId,status="open")=>({caseId,orderId,status,messages:[{}]});
  const active = [sample("CASE-1","111"),sample("CASE-2","222"),sample("CASE-3","333","closed")];
  const find = value=>lookup(active,"CASE-1",value);
  assert.match(find("random-id").error,/No active case/);
  assert.match(find("333").error,/No active case/);
  assert.match(find("CASE-1").error,/different case/);
  assert.match(find("111").error,/current case/);
  assert.equal(find(" case-2 ").other.caseId,"CASE-2");
  assert.equal(find("#222").other.caseId,"CASE-2");
  active.push(sample("CASE-4","222"));
  assert.match(find("222").error,/Several cases/);
  console.log("PASS - Merge lookup reports unknown, closed, self and ambiguous IDs and resolves unique matches.");
  assert.doesNotThrow(() => new Function(script), "Control Room script must parse.");
  assert.equal((await fetch(inbound + "approvals")).status, 403);

  for (const [route, method] of [
    ["queue", "GET"],
    ["orders", "POST"],
    ["reset", "POST"],
    ["webchat", "POST"],
  ]) {
    assert.equal((await fetch(inbound + route, { method })).status, 403);
  }
  for (const headers of [
    { ...operatorHeaders, origin: "https://untrusted.invalid" },
    { ...operatorHeaders, "content-type": "text/plain" },
  ])
    assert.equal((await fetch(inbound + "reset", { method: "POST", headers })).status, 403);
  if (localDemo) {
    const receipt = await send("webchat", { text: "Flames are coming out of my oven" });
    assert.ok(receipt.customerReply);
    assert.equal((await queue()).cases[0].priorityTier, "P0_SAFETY");
    const patch = await (await changes(firstPage.revision)).json();
    assert.ok(!patch.reset && patch.cases.some((c) => c.caseId === receipt.caseId));
    assert.equal(
      (await (await fetch(inbound + "replies/" + receipt.eventKey, { headers: operatorHeaders })).json())
        .customerReply,
      receipt.customerReply,
    );
    console.log("PASS · Demo reset clears temporary orders, preserves presets and supports keyless intake.");
  } else if (live) {
    const receipt = await send("webchat", {
      senderName: "Synthetic demo",
      senderEmail: "test-" + randomUUID() + "@example.com",
      text: "The AC handset shows a lock symbol and doesn't respond even after I changed both batteries. What should I check?",
    });
    const item = (await queue()).cases.find((c) => c.caseId === receipt.caseId);
    assert.ok(item?.messages.at(-1)?.classified, "Gemini did not finish assessing the event.");
    assert.ok(receipt.customerReply, "No reviewed guidance returned.");
    assert.equal(item.priorityTier, "P3_SIMPLE_FIX");
    console.log("PASS · Live Eve/Gemini webchat", item.priorityTier, receipt.status);
    const question = await send("webchat", {
      text: "Can I cancel without a refund? I'm only checking the policy.",
      senderEmail: randomUUID() + "@example.com",
    });
    const inquiry = (await queue()).cases.find((c) => c.caseId === question.caseId);
    assert.ok(inquiry?.messages.at(-1)?.classified && !/cancel|refund/.test(inquiry.activeIntent));
    const urgent = await send("webchat", {
      text: "The oven has flames coming out of the door.",
      senderEmail: randomUUID() + "@example.com",
    });
    assert.ok(urgent.customerReply);
    assert.equal((await queue()).cases.find((c) => c.caseId === urgent.caseId)?.priorityTier, "P0_SAFETY");
    console.log("PASS · Live policy question and immediate safety path.");
  } else {
    const initial = await send("instagram", {
      senderName: "Judge creator",
      senderHandle: "@judge.creator",
      followers: 12000,
      text: "Where is the blender? Everyone should see this delay.",
    });
    assert.equal(initial.status, "awaiting-input");
    const requests = await until(
      approvals,
      (items) => items.some((entry) => entry.tool === "post_public_reply"),
      "Eve never opened a public reply approval.",
    );
    const draft = requests.find((entry) => entry.tool === "post_public_reply");
    const draftRoute =
      "approvals/" + encodeURIComponent(draft.sessionId) + "/" + encodeURIComponent(draft.interactionId);
    assert.equal((await fetch(inbound + draftRoute, { method: "POST" })).status, 403);
    assert.equal(
      (await queue()).pendingActions.some((entry) => entry.caseId === draft.caseId),
      false,
    );

    await send("webchat", {
      senderName: "Judge safety",
      senderEmail: "judge-safety@example.com",
      text: "Machine ki body se current lag raha hai aur paas mein paani hai.",
    });
    let snapshot = await until(
      queue,
      (q) => q.alerts.some((a) => a.targetChannel === "#field-safety" && a.emailId),
      "Safety delivery did not finish.",
    );
    const safety = snapshot.cases[0];
    assert.equal(safety.priorityTier, "P0_SAFETY");
    const pr = snapshot.cases.find((entry) => entry.caseId === draft.caseId);
    assert.equal(pr.priorityTier, "P2_STANDARD");
    assert.equal(pr.trace.instagramReach.source, "composer");
    const safetyAlerts = snapshot.alerts.filter(
      (entry) => entry.caseId === safety.caseId && entry.targetChannel === "#field-safety",
    );
    assert.equal(safetyAlerts.length, 1);
    const [safetyAlert] = safetyAlerts;
    assert.equal(
      snapshot.outbox.find((entry) => entry.emailId === safetyAlert.emailId)?.status,
      "demo_outbox",
    );
    assert.equal(safetyAlert.deliveredToEmail, false);
    const mailDraft = (await approvals()).find(a => a.caseId === safety.caseId && a.tool === "critical_customer_email");
    assert.equal(mailDraft.review.toEmail, "judge-safety@example.com");
    const mailPath = "approvals/critical-email/" + mailDraft.interactionId;
    const edit = { subject: "Edited safety subject", body: "Reviewed guidance for this case.", toEmail: "other@example.com" };
    assert.equal((await action(mailPath, { ...edit, decision: "save", draftVersion: 1 })).status, 200);
    assert.equal((await queue()).outbox.some(m => m.category === "customer_reply"), false);
    assert.equal((await action(mailPath, { ...edit, decision: "approve", draftVersion: 1 })).status, 409);
    const approveMail = () => action(mailPath, { ...edit, decision: "approve", draftVersion: 2 });
    const results = await Promise.all([approveMail(), approveMail()]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    const replies = (await queue()).outbox.filter(m => m.category === "customer_reply" && m.caseId === safety.caseId);
    assert.equal(replies.length, 1);
    assert.equal(replies[0].to, mailDraft.review.toEmail);
    assert.equal(replies[0].subject, edit.subject);
    assert.equal(replies[0].body, edit.body);
    assert.equal(replies[0].status, "demo_outbox");
    console.log("PASS - Critical mail requires approval, locks the recipient and prevents double dispatch.");
    console.log("PASS · Safety outranks viral reach while Eve is parked for a public reply.");

    await send("webchat", {
      senderName: "Judge safety",
      senderEmail: "judge-safety@example.com",
      text: "Can you update me?",
    });
    await send("x", {
      senderName: "Judge fraud",
      senderHandle: "@judge.fraud",
      text: "The installer demanded extra cash.",
    });
    snapshot = await queue();
    assert.equal(snapshot.cases[0].caseId, safety.caseId);
    assert.equal(snapshot.cases[0].priorityTier, "P0_SAFETY");
    assert.ok(
      snapshot.cases.findIndex((entry) => entry.priorityTier === "P1_FRAUD") <
        snapshot.cases.findIndex((entry) => entry.caseId === pr.caseId),
    );
    assert.ok(snapshot.cases.some((entry) => entry.priorityTier === "P1_FRAUD"));
    assert.ok(
      snapshot.alerts.some(
        (a) =>
          a.targetChannel === "#fraud-ops" &&
          a.caseId === snapshot.cases.find((c) => c.priorityTier === "P1_FRAUD").caseId,
      ),
    );
    console.log("PASS · A routine follow-up preserves open safety, and fraud outranks viral PR.");

    await send("email", {
      senderName: "Counsel",
      senderEmail: "counsel@example.com",
      text: "This is a formal legal notice. Reply immediately.",
    });
    await send("email", {
      senderName: "Combined complaint",
      senderEmail: "combined@example.com",
      text: "This is a formal legal notice. The machine se current lag raha hai.",
    });
    await send("instagram", {
      senderName: "Unknown judge handle",
      senderHandle: "@unknown.judge",
      text: "Can you check the delivery?",
    });
    snapshot = await queue();
    const legal = snapshot.cases.find((entry) => entry.customerName === "Counsel");
    assert.equal(legal.legalHold, true);
    assert.equal(
      snapshot.alerts.find((entry) => entry.caseId === legal.caseId).targetChannel,
      "#legal-urgent",
    );
    assert.equal(
      snapshot.pendingActions.some((entry) => entry.caseId === legal.caseId),
      false,
    );
    const combined = snapshot.cases.find((entry) => entry.customerName === "Combined complaint");
    assert.equal(combined.priorityTier, "P0_SAFETY");
    assert.equal(combined.legalHold, true);
    assert.deepEqual(
      snapshot.alerts
        .filter((entry) => entry.caseId === combined.caseId)
        .map((entry) => entry.targetChannel)
        .sort(),
      ["#field-safety", "#legal-urgent"],
    );
    assert.equal(
      snapshot.cases.find((entry) => entry.customerName === "Unknown judge handle").trace.instagramReach
        .status,
      "unknown",
    );
    console.log("PASS · Legal hold and missing Instagram reach are handled correctly.");

    await send("email", {
      senderName: "Arun Prakash",
      senderEmail: "arun.prakash@example.com",
      orderId: "88213",
      text: "Please update me on my order.",
    });
    const autoMerged = await send("webchat", {
      senderName: "Arun Prakash",
      senderEmail: "arun.prakash@example.com",
      orderId: "88213",
      text: "Please cancel and refund my order.",
    });
    const matching = (await queue()).cases.filter((entry) => entry.orderId === "88213");
    assert.equal(matching.length, 1);
    assert.equal(autoMerged.caseId, matching[0].caseId);
    assert.equal(autoMerged.autoMergeReason, "Same order ID and email");
    assert.equal(matching[0].trace.identityLinkStatus, "AUTO_MERGED");
    assert.equal(matching[0].activeIntent, "cancel_refund");
    assert.ok(readFileSync(path.join(data, "audit.jsonl"), "utf8").includes('"source":"store_ops_mcp"'));
    console.log("PASS · MCP ERP lookup and cross-channel intent consolidation.");

    const order = { orderId: "99102", customerName: "Demo Buyer", productName: "Blender" };
    const saveOrder = (input) =>
      fetch(inbound + "orders", {
        method: "POST",
        headers: { ...operatorHeaders, "content-type": "application/json" },
        body: JSON.stringify(input),
      });
    const savedOrder = await saveOrder({ ...order, customerEmail: "  Buyer@example.com  " });
    assert.equal(savedOrder.status, 200);
    assert.equal((await savedOrder.json()).order.customerEmail, "buyer@example.com");
    assert.equal((await (await saveOrder(order)).json()).order.customerEmail, "buyer@example.com");
    assert.equal((await saveOrder({ ...order, customerEmail: "invalid" })).status, 400);
    await send("webchat", {
      senderName: "Demo Buyer",
      orderId: order.orderId,
      senderEmail: "buyer@example.com",
      text: "Please update my blender order.",
    });
    await send("email", {
      senderName: "Demo Buyer",
      orderId: order.orderId,
      senderEmail: "wrong@example.com",
      text: "Please update my blender order.",
    });
    const verifiedOrderCases = (await queue()).cases.filter(
      (entry) => entry.customerName === order.customerName,
    );
    const matched = verifiedOrderCases.find((entry) => entry.customerEmail === "buyer@example.com");
    const unmatched = verifiedOrderCases.find((entry) => entry.customerEmail === "wrong@example.com");
    assert.equal(matched?.orderId, order.orderId);
    assert.equal(matched?.trace.recordVerification, "VERIFIED_MATCH");
    assert.equal(unmatched?.orderId, null);
    assert.equal(unmatched?.trace.recordVerification, "NOT_FOUND");
    assert.match(unmatched.trace.recordSummary, /identity mismatch/i);
    console.log(
      "PASS · Custom ERP emails persist and verify against complaints with matching order IDs and emails.",
    );

    const publicUpdate = await send("instagram", {
      senderName: "Judge creator",
      senderHandle: "@judge.creator",
      followers: 12000,
      text: "Update for the same complaint. The blender arrived.",
    });
    assert.notEqual(publicUpdate.caseId, draft.caseId, "A shared handle must not auto-merge cases.");
    const publicCases = (await queue()).cases;
    const reviewed = await action("cases/" + draft.caseId + "/change", {
      action: "merge", force: true,
      version: publicCases.find(c => c.caseId === draft.caseId).version,
      value: publicUpdate.caseId,
      otherVersion: publicCases.find(c => c.caseId === publicUpdate.caseId).version,
    });
    assert.equal(reviewed.status, 200);
    assert.equal((await action(draftRoute, { decision: "approve" })).status, 409);
    await until(
      approvals,
      (items) =>
        items.some((entry) => entry.interactionId === draft.interactionId && entry.outcome === "declined"),
      "Stale approval did not settle.",
    );
    assert.equal(
      (await queue()).pendingActions.some((entry) => entry.caseId === draft.caseId),
      false,
    );
    const fresh = (await approvals()).find((item) => !item.outcome && item.caseId === draft.caseId);
    if (fresh) await action("approvals/" + fresh.sessionId + "/" + fresh.interactionId, { decision: "deny" });
    await send("instagram", {
      senderName: "Judge creator two",
      senderHandle: "@judge.second",
      likes: 5000,
      text: "My order is late.",
    });
    const approved = (await approvals()).find(
      (item) => !item.outcome && item.review.targetHandle === "judge.second",
    );
    assert.ok(approved, "The second public draft should await a fresh approval.");
    const acceptRoute = "approvals/" + approved.sessionId + "/" + approved.interactionId;
    assert.equal((await action(acceptRoute, { decision: "approve" })).status, 202);
    await until(
      approvals,
      (items) =>
        items.some((entry) => entry.interactionId === approved.interactionId && entry.outcome === "accepted"),
      "A valid operator approval did not settle.",
    );
    await until(
      queue,
      (value) =>
        value.pendingActions.some(
          (entry) =>
            entry.caseId === approved.caseId &&
            entry.status === "approved" &&
            entry.decidedBy === (localDemo ? "Demo" : "Judge operator") &&
            entry.sourceId,
        ),
      "Approval did not resume Eve and record the approved demo action.",
    );
    console.log("PASS · Unauthorized and stale approvals are blocked; a valid approval resumes Eve.");

    const hazardInput = {
      senderName: "Offline model",
      senderEmail: "offline@example.com",
      sourceEventId: randomUUID(),
      text: "The appliance is sparking. [fixture model unavailable]",
    };
    const sendOffline = () =>
      fetch(inbound + "webchat?wait=1", {
        method: "POST",
        headers: operatorHeaders,
        body: JSON.stringify(hazardInput),
      }).then((res) => res.json());
    const began = Date.now();
    const [offline, replay] = await Promise.all([sendOffline(), sendOffline()]);
    assert.ok(offline.duplicate || replay.duplicate);
    assert.ok((offline.duplicate ? replay : offline).customerReply);
    assert.equal(offline.caseId, replay.caseId);
    assert.ok(offline.customerReply && replay.customerReply);
    assert.ok(Date.now() - began < 300000);
    const outageSnapshot = await queue();
    const outageCase = outageSnapshot.cases.find((c) => c.caseId === offline.caseId);
    assert.equal(outageCase.messages.length, 1);
    assert.equal(outageCase.priorityTier, "P0_SAFETY");
    assert.ok(
      outageSnapshot.alerts.some((a) => a.caseId === offline.caseId && a.targetChannel === "#field-safety"),
    );
    const changed = await fetch(inbound + "webchat", {
      method: "POST",
      headers: operatorHeaders,
      body: JSON.stringify({ ...hazardInput, text: "Different complaint" }),
    });
    assert.equal(changed.status, 409);
    console.log(
      "PASS · A failed model and simultaneous webhook replay preserve one safety case, alert and channel reply.",
    );

    const secondOrder = { ...order, orderId: "99103", customerEmail: "buyer@example.com" };
    assert.equal((await saveOrder(secondOrder)).status, 200);
    await send("email", {
      senderName: "Demo Buyer",
      senderEmail: secondOrder.customerEmail,
      orderId: secondOrder.orderId,
      text: "Please cancel and refund my order.",
    });
    const byEmail = (await queue()).cases.filter((c) => c.customerEmail === secondOrder.customerEmail);
    assert.equal(byEmail.length, 2);
    assert.ok(byEmail.some((c) => c.orderId === order.orderId && c.activeIntent !== "cancel_refund"));
    assert.ok(byEmail.some((c) => c.orderId === secondOrder.orderId && c.activeIntent === "cancel_refund"));

    const wrongName = await send("webchat", {
      senderName: "Different Buyer", senderEmail: "buyer@example.com",
      orderId: order.orderId, text: "Please update my blender order.",
    });
    const mismatch = (await queue()).cases.find(c => c.caseId === wrongName.caseId);
    assert.notEqual(mismatch.caseId, matched.caseId);
    assert.equal(mismatch.orderId, null);
    assert.match(mismatch.trace.recordSummary, /identity mismatch/i);
    assert.equal(mismatch.messages.at(-1).verification.orderId, undefined);
    const simple = await send("webchat", {
      senderName: "Remote buyer",
      senderEmail: "remote@example.com",
      text: "My remote buttons are locked.",
    });
    assert.ok(simple.customerReply);
    assert.equal((await queue()).cases.find((c) => c.caseId === simple.caseId).status, "open");
    assert.equal((await action("replies/" + simple.eventKey + "/delivered")).status, 204);
    assert.equal((await queue()).cases.find((c) => c.caseId === simple.caseId).status, "open");
    console.log("PASS · Separate orders stay separate; displaying advice keeps a case open.");

    const db = new DatabaseSync(path.join(data, "support.sqlite"));
    db.prepare(
      "UPDATE records SET body=json_set(body,'$.createdAt',?) WHERE collection='alerts' AND id=?",
    ).run(new Date(Date.now() - 360000).toISOString(), safetyAlert.alertId);
    db.close();
    for (let run = 0; run < 2; run++) {
      const result = await fetch(origin + "/eve/v1/dev/schedules/p0-acknowledgement", { method: "POST" });
      assert.ok(result.ok, await result.text());
      await until(
        queue,
        (value) => value.alerts.some((entry) => entry.followUpFor === safetyAlert.alertId),
        "P0 follow-up did not run.",
      );
    }
    assert.equal(
      (await queue()).alerts.filter((entry) => entry.followUpFor === safetyAlert.alertId).length,
      1,
    );
    const aged = new DatabaseSync(path.join(data, "support.sqlite"));
    aged
      .prepare("UPDATE records SET body=json_set(body,'$.createdAt',?) WHERE collection='alerts' AND id=?")
      .run(new Date(Date.now() - 660000).toISOString(), safetyAlert.alertId);
    aged.close();
    await fetch(origin + "/eve/v1/dev/schedules/p0-acknowledgement", { method: "POST" });
    await until(
      queue,
      (q) =>
        q.alerts.some((a) => a.followUpFor === safetyAlert.alertId && a.targetChannel === "#duty-manager"),
      "Second escalation did not reach the duty manager.",
    );
    assert.equal((await action("alerts/" + safetyAlert.alertId + "/acknowledge")).status, 200);
    assert.equal(
      (await queue()).alerts.find((entry) => entry.alertId === safetyAlert.alertId).acknowledgedBy,
      localDemo ? "Demo" : "Judge operator",
    );
    console.log(
      "PASS · Native Eve schedule escalates unacknowledged P0 to the lead and duty manager; the operator can acknowledge it.",
    );
  }
} catch (error) {
  if (live)
    console.error(
      "Live check failed",
      error.message.slice(0, 240),
      logs
        .match(
          /quota|RESOURCE_EXHAUSTED|fetch failed|ENOTFOUND|ECONNRESET|INVALID_ARGUMENT|UNAVAILABLE|API_KEY_INVALID|model not found/gi,
        )
        ?.slice(-3),
    );
  else {
    console.error(error.message);
    console.error(logs.slice(-7000));
  }
  process.exitCode = 1;
} finally {
  await Promise.all(
    children.map(async (child) => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const stopped = once(child, "exit").catch(() => {});
      child.kill();
      await stopped;
    }),
  );
  const resolvedRuns = realpathSync(runs);
  const resolvedSandbox = realpathSync(sandbox);
  if (path.dirname(resolvedSandbox) === resolvedRuns && path.basename(resolvedSandbox).startsWith("run-")) {
    rmSync(resolvedSandbox, { recursive: true, force: true });
  }
}
