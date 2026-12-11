import { dashboardStyles } from "./dashboard-styles.js";
import { dashboardThreadScript } from "./dashboard-threads.js";

export function renderControlRoomHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Nandini's Control Room — Angry Customer Queue (eve)</title>
  <style>${dashboardStyles}</style>
</head>
<body>
  <header>
    <div class="toolbar">
      <div class="brand">
        <span class="mark" aria-hidden="true"><i></i><i></i><i></i></span>
        <div><h1>Nandini’s Control Room</h1><small>Customer operations · Powered by Eve</small></div>
      </div>
      <div class="actions">
        <button id="morningBatch" onclick="fireAllMorningQueue()">Run morning queue (8)</button>
        <button onclick="triggerSchedule('sla-sweep')">Run SLA sweep</button>
        <button onclick="triggerSchedule('daily-product-digest')">Run EOD digest</button>
        <button class="danger" onclick="resetDemo()">Reset store</button>
      </div>
    </div>
  </header>
  <nav class="section-picker" aria-label="Dashboard sections">
    <label for="sectionPicker">View</label>
    <select id="sectionPicker" onchange="selectSection(this.value)">
      <option value="compose">New complaint</option>
      <option value="conversation">Conversation</option>
      <option value="operations">Queue, alerts &amp; outbox</option>
      <option value="samples">Sample complaints</option>
      <option value="orders">ERP test orders</option>
    </select>
  </nav>
  <div id="statusBar" class="status-bar" role="status" hidden></div>
  <main class="grid" data-section="compose">
      <section class="card compose" id="compose" aria-labelledby="composeTitle">
        <h2 id="composeTitle">New complaint</h2>
        <div class="scroll-area" tabindex="0" role="region" aria-label="Complaint fields">
        <p class="sub">Write in English, Hindi, Hinglish, or Tamil.</p>
        <div class="row">
          <div>
            <label for="c_channel">Channel</label>
            <select id="c_channel">
              <option value="webchat">Website Chat</option>
              <option value="email">Email</option>
              <option value="instagram">Instagram Comment</option>
              <option value="x">X (Twitter)</option>
            </select>
          </div>
          <div>
            <label for="c_name">Customer Name</label>
            <input id="c_name" placeholder="e.g. Priya Sharma" />
          </div>
        </div>
        <div class="row">
          <div>
            <label for="c_handle">Email or @Handle</label>
            <input id="c_handle" placeholder="priya@example.com or @handle" />
          </div>
          <div>
            <label for="c_order">Order ID (optional)</label>
            <input id="c_order" placeholder="e.g. 88213" />
          </div>
        </div>
        <div class="row">
          <div>
            <label for="c_followers">Followers (IG/X)</label>
            <input id="c_followers" type="number" value="0" />
          </div>
          <div>
            <label for="c_attach">Attachment (Email)</label>
            <input id="c_attach" placeholder="e.g. legal_notice.pdf" />
          </div>
        </div>
        <label for="c_text">Complaint Message</label>
        <textarea id="c_text" placeholder="Type any unseen scenario, e.g. 'washing machine se current lag raha hai'"></textarea>
        </div>
        <button class="submit" onclick="sendCustomComplaint()">Send to Eve</button>
      </section>
      <div class="inbox">
        <section class="card" id="conversation" aria-labelledby="threadTitle">
          <div class="section-title"><h2 id="threadTitle">Conversation</h2><span id="threadCount" class="counter">0 threads</span></div>
          <div class="scroll-area" id="conversationScroll" tabindex="0" role="region" aria-label="Conversation threads">
            <div class="empty" id="threadEmpty"><strong>No conversations yet</strong><p>Send a complaint to see Eve’s reply here.</p></div>
            <div id="threads"></div>
          </div>
        </section>
        <section class="card operations" id="operations" aria-label="Operations">
          <div class="ops-nav" role="group" aria-label="Operations views">
            <button aria-controls="casesPanel" aria-pressed="true" onclick="showPanel(this)">Priority queue</button>
            <button aria-controls="alertsPanel" aria-pressed="false" onclick="showPanel(this)">Team alerts</button>
            <button aria-controls="outboxPanel" aria-pressed="false" onclick="showPanel(this)">Email outbox</button>
          </div>
          <section class="ops-panel" id="casesPanel" aria-label="Priority queue"><h2>Cases by risk</h2><div id="spikesBox"></div><div class="queue-list" id="queueList" tabindex="0" role="region" aria-label="Cases by risk">Loading queue…</div></section>
          <section class="ops-panel" id="alertsPanel" aria-label="Team alerts" hidden><h2>Team alerts</h2><div class="record-list" tabindex="0" id="alertsList" role="region" aria-label="Alert list"></div></section>
          <section class="ops-panel" id="outboxPanel" aria-label="Email outbox" hidden><h2>Email outbox</h2><div class="record-list" tabindex="0" id="outboxList" role="region" aria-label="Outbound messages"></div></section>
        </section>
      </div>
      <aside class="extras">
      <div class="card" id="samples">
        <h2>Sample complaints</h2>
        <div class="scroll-area" tabindex="0" role="region" aria-label="Sample complaints"><div class="preset-grid">
          <button class="preset-btn" onclick="firePreset(0)">Arun (Email #3)</button>
          <button class="preset-btn" onclick="firePreset(1)">@divya.cooks (12k IG)</button>
          <button class="preset-btn" onclick="firePreset(2)">Lakshmi (Geyser P0)</button>
          <button class="preset-btn" onclick="firePreset(3)">Mohit (Refund Conflict)</button>
          <button class="preset-btn" onclick="firePreset(4)">@techwithsam (₹500 X)</button>
          <button class="preset-btn" onclick="firePreset(5)">Sunita (AC Remote)</button>
          <button class="preset-btn" onclick="firePreset(6)">Law Firm (Legal Hold)</button>
          <button class="preset-btn" onclick="firePreset(7)">Arun (Email #4 Cancel)</button>
        </div></div>
      </div>

      <details class="card" id="orders"><summary class="extra-title">ERP test orders</summary>
        <div class="scroll-area" tabindex="0" role="region" aria-label="ERP order fields">
        <div class="row">
          <div><label for="o_id">Order ID</label><input id="o_id" placeholder="99101" /></div>
          <div><label for="o_name">Customer Name</label><input id="o_name" placeholder="Rohan K." /></div>
        </div>
        <div class="row">
          <div><label for="o_prod">Product</label><input id="o_prod" placeholder="CrispPro Air Fryer" /></div>
          <div><label for="o_status">Status</label>
            <select id="o_status">
              <option value="delayed">delayed</option>
              <option value="delivered">delivered</option>
              <option value="cancelled">cancelled</option>
            </select>
          </div>
        </div>
        <div class="row">
          <div><label for="o_refund">Refund Status</label>
            <select id="o_refund">
              <option value="none">none</option>
              <option value="processed">processed (conflict test)</option>
            </select>
          </div>
          <div><label for="o_amt">Amount (₹)</label><input id="o_amt" type="number" value="4999" /></div>
        </div>
        <button class="submit" onclick="seedOrder()">Save test order</button>
        </div>
      </details>
      </aside>
  </main>

<script>
${dashboardThreadScript}

function selectSection(id) {
  document.getElementById("sectionPicker").value = id;
  document.querySelector("main").dataset.section = id;
  if (id === "orders") document.getElementById("orders").open = true;
}

function showPanel(selected) {
  for (const button of document.querySelectorAll(".ops-nav button")) {
    button.setAttribute("aria-pressed", String(button === selected));
    document.getElementById(button.getAttribute("aria-controls")).hidden = button !== selected;
  }
  const activePanel = document.getElementById(selected.getAttribute("aria-controls"));
  const list = activePanel.querySelector(".queue-list, .record-list");
  if (list) fitListToTwoItems(list);
}

const PRESETS = [
  { channel: "email", senderName: "Arun Prakash", senderEmail: "arun.prakash@example.com", orderId: "88213", text: "Order #88213 still not delivered. Very disappointed. Please update." },
  { channel: "instagram", senderName: "Divya", senderHandle: "@divya.cooks", followers: 12000, likes: 180, text: "WORST BRAND EVER!!! mixer stopped in 2 weeks, never buying again 😡" },
  { channel: "webchat", senderName: "Lakshmi R.", senderEmail: "lakshmi.r@example.com", text: "geyser making sparking sound and burning smell, is it safe to use?? have small kids at home" },
  { channel: "email", senderName: "Mohit Jain", senderEmail: "mohit.jain@example.com", orderId: "87904", text: "Kindly refund ₹2,499 for the order cancelled on 3rd. It's been 10 days." },
  { channel: "x", senderName: "Sam", senderHandle: "@techwithsam", followers: 4200, likes: 95, text: "@brand your installation guy asked me for ₹500 extra cash 'for fitting'. Is this official??" },
  { channel: "webchat", senderName: "Sunita", senderEmail: "sunita.devi@example.com", text: "bhaiya AC ka remote kaam nahi kar raha, battery daali phir bhi" },
  { channel: "email", senderName: "Mehta & Associates Law Firm", senderEmail: "notices@mehtalaw.example.com", attachmentName: "legal_notice_washing_machine.pdf", text: "On behalf of our client, regarding the defective washing machine... (Attached: formal legal notice under Consumer Protection Act.)" },
  { channel: "email", senderName: "Arun Prakash", senderEmail: "arun.prakash@example.com", orderId: "88213", text: "Forget it. Cancel the order and refund me." }
];

function setStatus(msg) {
  const el = document.getElementById("statusBar");
  el.hidden = false;
  el.textContent = msg;
}

async function submitComplaint(payload, waitForReply) {
  const res = await fetch("/eve/v1/inbound/" + payload.channel + (waitForReply ? "?wait=1" : ""), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Eve returned HTTP " + res.status + ".");
  return data;
}

async function sendPayload(payload, reveal = true) {
  const view = startThread(payload);
  if (reveal) {
    selectSection("conversation");
    document.getElementById("conversationScroll").scrollTop = 0;
  }
  try {
    const data = await submitComplaint(payload, true);
    finishThread(view, data);
  } catch (error) {
    finishThread(view, {status:"failed", message:"Could not confirm the complaint result. " + error.message});
  } finally {
    await refresh();
  }
}

async function firePreset(idx) { await sendPayload(PRESETS[idx]); }

async function fireAllMorningQueue() {
  const button = document.getElementById("morningBatch");
  if (button.disabled) return;
  button.disabled = true;
  try {
    const pending = [];
    for (const payload of PRESETS) {
      pending.push(sendPayload(payload, pending.length === 0));
      await new Promise(resolve => setTimeout(resolve, 900));
    }
    await Promise.all(pending);
  } finally {
    button.disabled = false;
  }
}

async function sendCustomComplaint() {
  const channel = document.getElementById("c_channel").value;
  const senderName = document.getElementById("c_name").value.trim() || "Anonymous Buyer";
  const handleOrEmail = document.getElementById("c_handle").value.trim();
  const payload = {
    channel,
    senderName,
    senderEmail: handleOrEmail.includes("@") && !handleOrEmail.startsWith("@") ? handleOrEmail : undefined,
    senderHandle: handleOrEmail.startsWith("@") ? handleOrEmail : undefined,
    orderId: document.getElementById("c_order").value.trim() || undefined,
    followers: Number(document.getElementById("c_followers").value || 0),
    attachmentName: document.getElementById("c_attach").value.trim() || undefined,
    text: document.getElementById("c_text").value.trim()
  };
  if (!payload.text) return alert("Enter a complaint message first.");
  await sendPayload(payload);
}

async function seedOrder() {
  const orderId = document.getElementById("o_id").value.trim();
  if (!orderId) return alert("Order ID required");
  await fetch("/eve/v1/inbound/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      orderId,
      customerName: document.getElementById("o_name").value.trim() || "Custom Judge Customer",
      productName: document.getElementById("o_prod").value.trim() || "Home Appliance",
      status: document.getElementById("o_status").value,
      refundStatus: document.getElementById("o_refund").value,
      amountInr: Number(document.getElementById("o_amt").value || 2999)
    })
  });
  setStatus("ERP Order #" + orderId + " saved to live store.");
}

async function triggerSchedule(name) {
  setStatus("Triggering eve schedule: " + name + "...");
  const res = await fetch("/eve/v1/dev/schedules/" + name, { method: "POST" });
  setStatus("Schedule '" + name + "' triggered (HTTP " + res.status + "). Refreshing alerts & outbox...");
  setTimeout(refresh, 1500);
}

async function resetDemo() {
  await fetch("/eve/v1/inbound/reset", { method: "POST" });
  document.getElementById("threads").replaceChildren();
  document.getElementById("threadCount").textContent = "0 threads";
  document.getElementById("threadEmpty").hidden = false;
  setStatus("Store reset to clean initial seed.");
  refresh();
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c]));
}

function fitListToTwoItems(list) {
  const previousScrollTop = list.scrollTop;
  list.style.maxHeight = "none";
  list.scrollTop = 0;
  const items = list.querySelectorAll(".case-item");
  if (items.length > 2) {
    list.style.maxHeight = (items[1].getBoundingClientRect().bottom - list.getBoundingClientRect().top) + "px";
  } else {
    list.style.maxHeight = "";
  }
  list.scrollTop = previousScrollTop;
}

function fitVisibleListsToTwoItems() {
  for (const list of document.querySelectorAll(".queue-list, .record-list")) {
    if (list.getClientRects().length) fitListToTwoItems(list);
  }
}

window.addEventListener("resize", fitVisibleListsToTwoItems);

async function refresh() {
  try {
    const res = await fetch("/eve/v1/inbound/queue");
    const data = await res.json();

    const spikesBox = document.getElementById("spikesBox");
    if (data.spikes && data.spikes.length) {
      spikesBox.innerHTML = data.spikes.map(s =>
        '<div class="status-bar spike">🔥 EMERGING DEFECT SPIKE: ' +
        esc(s.productCategory.toUpperCase()) + ' / ' + esc(s.defectSymptom) + ' (' + s.count + ' cases in 24h)</div>'
      ).join("");
    } else { spikesBox.innerHTML = ""; }

    const queueList = document.getElementById("queueList");
    queueList.innerHTML = (data.cases || []).map(c => {
      const latest = c.messages[c.messages.length - 1];
      const guards = (c.trace?.guardrailsApplied || []).map(g => '<span class="pill">' + esc(g) + '</span>').join("");
      return '<div class="case-item">' +
        '<div class="case-head">' +
          '<div><strong>' + esc(c.caseId) + ' (v' + c.version + ')</strong> · ' + esc(c.customerName) +
          (c.orderId ? ' · Order #' + esc(c.orderId) : ' · <em>No Order #</em>') + '</div>' +
          '<span class="badge ' + esc(c.priorityTier) + '">' + esc(c.priorityTier) + (c.legalHold ? ' · HARD SILENCE' : '') + '</span>' +
        '</div>' +
        '<div class="meta">Intent: <strong>' + esc(c.activeIntent) + '</strong> · Messages: ' + c.messages.length + ' · Channels: ' + esc([...new Set(c.messages.map(m => m.channel))].join(", ")) + ' · Score: ' + c.subScore + '</div>' +
        '<div class="msg-box"><strong>Latest (' + esc(latest?.channel) + '):</strong> ' + esc(latest?.text) + '</div>' +
        '<div class="trace">' +
          '<div><strong>Decision Trace:</strong> Lang=' + esc(c.trace?.languageDetected) + ' | Tone=' + esc(c.trace?.tone) + ' | Record=' + esc(c.trace?.recordVerification) + ' | Link=' + esc(c.trace?.identityLinkStatus) + '</div>' +
          (c.trace?.toneVsRiskOverride ? '<div style="color:#942d24;"><strong>Tone vs Risk:</strong> ' + esc(c.trace.toneVsRiskOverride) + '</div>' : '') +
          '<div><strong>Why:</strong> ' + esc(c.trace?.reasoningSummary) + '</div>' +
          '<div>' + guards + '</div>' +
        '</div>' +
      '</div>';
    }).join("") || '<div class="sub">Queue empty.</div>';
    document.getElementById("alertsList").innerHTML = (data.alerts || []).slice(0, 12).map(a =>
      '<div class="case-item">' +
        '<div class="case-head"><strong>' + esc(a.targetChannel) + '</strong><span class="badge ' + esc(a.priorityTier) + '">' + esc(a.priorityTier) + '</span></div>' +
        '<div style="font-size:12px;margin-top:4px;font-weight:600;">' + esc(a.title) + '</div>' +
        '<pre>' + esc(a.body) + '</pre>' +
      '</div>'
    ).join("") || '<div class="sub">No team alerts yet.</div>';

    document.getElementById("outboxList").innerHTML = (data.outbox || []).slice(0, 10).map(m =>
      '<div class="case-item">' +
        '<div class="case-head"><strong>' + esc(m.subject) + '</strong><span class="pill">' + esc(m.deliveryMode) + '</span></div>' +
        '<div class="meta">To: ' + esc(m.to) + '</div>' +
        '<pre>' + esc(m.body) + '</pre>' +
      '</div>'
    ).join("") || '<div class="sub">No outbound emails yet.</div>';
    fitVisibleListsToTwoItems();
  } catch (e) { console.error(e); }
}

refresh();
setInterval(refresh, 4000);
</script>
</body>
</html>`;
}
