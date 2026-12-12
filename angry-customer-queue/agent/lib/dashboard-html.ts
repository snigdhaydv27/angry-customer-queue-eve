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
<aside id="rail">
<div class="logo"><svg width="32" height="32" viewBox="0 0 32 32" fill="none"><rect width="32" height="32" rx="10" fill="#6846ee"/><path d="M6 12l10-6 10 6-10 6z" fill="white"/><path d="M7 17l9 5 9-5M7 22l9 5 9-5" stroke="white" stroke-width="2" stroke-linecap="round"/></svg><b>Control Room</b></div>
<nav>
<small>Workspace</small>
<button data-view="casesPanel" aria-current="page" data-icon="inbox">Priority queue <i id="caseCount"></i></button>
<button data-view="conversation" data-icon="chat">Conversations</button>
<button data-view="alertsPanel" data-icon="bell">Team alerts <i id="alertCount"></i></button>
<button data-view="approvalsPanel" data-icon="check">Approvals <i id="approvalCount"></i></button>
<button data-view="outboxPanel" data-icon="mail">Email outbox</button>
<small>Demo tools</small>
<button data-view="samples" data-icon="grid">Sample complaints</button>
<button data-view="orders" data-icon="box">ERP test orders</button>
<small>Schedules</small>
<button data-icon="clock" onclick="triggerSchedule('sla-sweep')">Run SLA sweep</button>
<button data-icon="shield" onclick="triggerSchedule('p0-acknowledgement')">Check P0 alerts</button>
<button data-icon="chart" onclick="triggerSchedule('daily-product-digest')">Run EOD digest</button>
</nav>
<button onclick="resetDemo()" data-icon="reset">Reset store</button>
<footer><span class="avatar">N</span><div><b>Nandini</b><div class="meta">Support lead</div></div></footer>
</aside>
<button id="shade" aria-label="Close navigation" onclick="toggleRail()"></button>
<main id="operations">
<header><button id="menu" aria-label="Toggle navigation" onclick="toggleRail()" data-icon="panel"></button><div class="crumb">Workspace　/　</div><b id="crumb">Priority queue</b><time id="date"></time><span id="live">Connecting</span><button data-icon="refresh" aria-label="Refresh queue" onclick="refresh()"></button></header>
<div class="page">
<div class="title"><h1 id="heading">Priority queue</h1><button id="morningBatch" data-icon="play" onclick="fireAllMorningQueue()">Run morning queue</button><button class="primary" data-icon="plus" onclick="openCompose()">New complaint</button></div>
<section id="casesPanel" class="view">
<div id="stats">
<button data-icon="inbox" onclick="filterRisk('')"><span>Open cases<b id="openTotal">–</b></span></button>
<button data-icon="alert" onclick="filterRisk('0')"><span>Critical · P0<b id="urgentTotal">–</b></span></button>
<button data-icon="clock" onclick="selectSection('approvalsPanel')"><span>Pending approvals<b id="pendingTotal">–</b></span></button>
<button data-icon="check" onclick="filterRisk('done')"><span>Resolved<b id="doneTotal">–</b></span></button>
</div>
<div id="spikesBox"></div>
<div class="desk">
<section class="card list"><div class="case-head"><h2 id="listTitle">All cases</h2><span id="shownCount" class="meta"></span><button id="archive" onclick="toggleArchive()">Show resolved</button></div>
<div class="filters"><label data-icon="search"><input type="search" id="search" placeholder="Search cases…" aria-label="Search cases" oninput="renderCases()"></label><select aria-label="Filter by priority" id="risk" onchange="renderCases()"><option value="">All risks</option><option value="0">P0</option><option value="1">P1</option><option value="2">P2</option><option value="3">P3</option></select></div>
<div id="queueList">Loading cases…</div></section>
<section class="card" id="reader" tabindex="0" aria-label="Selected case"></section>
</div></section>
<div id="statusBar" role="status" hidden></div><div id="successToast" role="status"></div>
        <section class="card view" hidden id="conversation" aria-labelledby="threadTitle">
          <div class="section-title"><h2 id="threadTitle">Conversation</h2><span id="threadCount" class="counter">0 threads</span></div>
          <div class="scroll-area" id="conversationScroll" tabindex="0" role="region" aria-label="Conversation threads">
            <div class="empty" id="threadEmpty"><strong>No conversations yet</strong><p>Send a complaint to see Eve’s reply here.</p></div>
            <div id="threads"></div>
          </div>
        </section>
          <section class="card view" id="alertsPanel" aria-label="Team alerts" hidden><h2>Team alerts</h2><div class="record-list" tabindex="0" id="alertsList" role="region" aria-label="Alert list"></div></section>
          <section class="card view" id="approvalsPanel" aria-label="Approvals" hidden><h2>Review requested actions</h2><label>Operator key <input id="operatorKey" type="password" autocomplete="off" placeholder="Optional on localhost"></label> <button class="primary" onclick="refresh()">Load approvals</button><div class="record-list" id="approvalsList" aria-live="polite"></div></section>
          <section class="card view" id="outboxPanel" aria-label="Email outbox" hidden><h2>Email outbox</h2><div class="record-list" tabindex="0" id="outboxList" role="region" aria-label="Outbound messages"></div></section>
      <div class="card view" hidden id="samples">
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

      <section class="card view" id="orders" hidden>
        <div class="scroll-area" tabindex="0" role="region" aria-label="ERP order fields">
        <div class="row">
          <div><label for="o_id">Order ID</label><input id="o_id" placeholder="99101" /></div>
          <div><label for="o_name">Customer Name</label><input id="o_name" placeholder="Rohan K." /></div>
        </div>
        <label for="o_email">Customer email</label>
        <input id="o_email" type="email" placeholder="rohan@example.com" aria-describedby="o_email_help" />
        <p class="sub" id="o_email_help">Use the same email on the complaint. Leave this blank to use the demo order’s default email.</p>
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
        <button id="saveTestOrder" class="submit" onclick="seedOrder()">Save test order</button>
        <p id="seedOrderError" class="form-error" role="alert" hidden></p>
        </div>
      </section>
</div></main>
<dialog id="composer"><button class="close" onclick="this.closest('dialog').close()" aria-label="Close">×</button>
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
            <label for="c_followers">Demo follower count (IG/X)</label>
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
</dialog>
<script>
${dashboardThreadScript}

const $=id=>document.getElementById(id);
const icons={
 person:"M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
 transfer:"M3 7h17m-5-5 5 5-5 5M21 17H4m5-5-5 5 5 5",
 merge:"M6 20v-5q0-3 6-5t6-5M18 20v-5q0-3-6-5T6 5",
 inbox:"M2 13l4-9h12l4 9v7H2z M2 13h6l2 3h4l2-3h6",
 chat:"M21 11a9 9 0 0 1-13 8l-6 2 2-6A9 9 0 1 1 21 11z M8 10h8m-8 4h4",
 bell:"M5 10a7 7 0 0 1 14 0q0 5 2 7H3q2-2 2-7M10 21h4",
 check:"M21 12a9 9 0 1 1-9-9q3 0 5 1 M8 11l4 4L22 4",
 mail:"M2 5h20v14H2z M2 5l10 8L22 5",grid:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
 box:"M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5M12 12v10M8 5l9 5",
 clock:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v6l4 2",
 shield:"M12 2l9 4v5q0 7-9 11-9-4-9-11V6z M12 8v4m0 3v.5",
 chart:"M3 3v18h18 M8 16v-4m5 4V5m5 11V9",
 reset:"M3 10a9 9 0 1 1 2 8 M3 4v6h6",
 panel:"M2 4h20v16H2zM9 4v16", refresh:"M3 10a9 9 0 0 1 17-3 M20 2v6h-6 M21 14a9 9 0 0 1-17 3 M4 22v-6h6",
 play:"M6 4l13 8-13 8z",plus:"M12 4v16M4 12h16",
 alert:"M10 4q2-3 4 0l8 15q1 2-2 2H4q-3 0-2-2zM12 9v4m0 4v.2",
 search:"M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6",
 star:"M10 3Q10 12 2 13Q10 13 10 22Q11 13 19 13Q11 12 10 3M19 2v6m-3-3h6"
};
function icon(name){return '<svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+icons[name]+'"/></svg>'}
document.querySelectorAll('[data-icon]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon)));
$('date').textContent=new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
for(const el of document.querySelectorAll('#rail button')){
 el.title=el.getAttribute('aria-label')||el.childNodes[1].textContent.trim();
 el.setAttribute('aria-label',el.title);
}
function toggleRail(){document.body.classList.toggle('toggle')}
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&matchMedia('(max-width:950px)').matches)document.body.classList.remove('toggle')
})
function openCompose(){$('composer').showModal()}
function selectSection(id){
 const b=document.querySelector('[data-view="'+id+'"]');
 document.querySelectorAll('[data-view]').forEach(el=>el.setAttribute('aria-current',el===b?'page':'false'));
 document.querySelectorAll('.view').forEach(el=>el.hidden=el.id!==id);
 $('heading').textContent=$('crumb').textContent=Array.from(b.childNodes).find(n=>n.nodeType===3).textContent.trim();
 if(matchMedia('(max-width:950px)').matches)document.body.classList.remove('toggle');
 if($('composer').open)$('composer').close();
}
document.querySelectorAll('[data-view]').forEach(el=>el.onclick=()=>selectSection(el.dataset.view));
let selected=null;
function filterRisk(value){
 archive=value==="done";$('risk').value=archive?"":value;$('search').value="";
 $('archive').textContent=archive?"Show active":"Show resolved";
 $('queueList').scrollTop=0;
 renderCases()
}
function face(name){return '<span class="avatar">'+esc(name.split(' ').filter(Boolean).slice(0,2).map(n=>n[0]).join('').toUpperCase())+'</span>'}
function badge(c){return '<span class="badge '+esc(c.priorityTier)+'">'+esc(c.priorityTier.replaceAll('_',' '))+'</span>'}
function channelName(m){return ({email:'Email',webchat:'Web chat',x:'X',instagram:'Instagram'})[m.channel]||m.channel}
function when(m){return esc(new Date(m.occurredAt||m.receivedAt).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}))}
function renderCases(){
 const list=$('queueList'),reader=$('reader'),q=$('search').value.trim().toLowerCase();
 const all=caseCache.filter(c=>c.messages.length);
 const done=c=>["closed","auto_resolved"].includes(c.status);
 const active=all.filter(c=>!done(c));
 $('caseCount').textContent=$('openTotal').textContent=active.length;
 $('doneTotal').textContent=all.length-active.length;
 $('urgentTotal').textContent=active.filter(c=>!c.tierRank).length;
 const rows=all.filter(c=>done(c)===archive && (!$('risk').value||String(c.tierRank)===$('risk').value) && (!q||[c.caseId,c.customerName,c.orderId,c.customerEmail,...c.messages.map(m=>m.text)].join(' ').toLowerCase().includes(q)));
 const risk=$('risk').value;
 $('listTitle').textContent=archive?'Resolved cases':'All cases';
 Array.from($('stats').children).forEach((tab,i)=>{
 const current=archive?3:risk==="0"?1:risk?-1:0;
 if(i!==2)tab.setAttribute('aria-pressed',String(i===current));
 });
 $('shownCount').textContent=rows.length+' shown';
 const current=rows.find(c=>c.caseId===selected)||rows[0];
 selected=current?.caseId;
 const html=rows.map(c=>{
 const m=c.messages.at(-1);
 return '<button class="ticket" data-ticket="'+esc(c.caseId)+'" aria-pressed="'+(c===current)+'">'+face(c.customerName)+'<div><div class="case-head"><b>'+esc(c.customerName)+'</b><time>'+when(m)+'</time></div><div class="snippet">'+esc(m.text)+'</div><div class="tags">'+badge(c)+esc(channelName(m))+' <span>·</span> '+esc(c.caseId)+'</div></div></button>'
 }).join('')||'<p class="empty">No matching cases</p>';
 if(list.dataset.html!==html){list.innerHTML=html;list.dataset.html=html}
 const c=current;
 if(!c){reader.innerHTML='<div class="empty">Select a case to view its conversation.</div>';reader.dataset.key='';return}
 const key=JSON.stringify(c);
 if(reader.dataset.key===key)return;
 if(reader.dataset.id!==c.caseId)reader.scrollTop=0;
 reader.dataset.id=c.caseId;
 reader.dataset.key=key;
 const t=c.trace;
 reader.innerHTML='<div class="case-head person">'+face(c.customerName)+'<div><h2>'+esc(c.customerName)+'</h2><div class="meta">'+esc(c.caseId)+' · '+(c.orderId?'Order #'+esc(c.orderId):'No order number')+'</div></div>'+badge(c)+'</div>'+
 (c.legalHold?'<strong class="badge P0_LEGAL">Legal hold · No customer contact</strong>':'')+
 '<div class="reader-body"><h3>Conversation <span>'+c.messages.length+'</span></h3>'+
 c.messages.map(m=>'<article><div class="meta">'+icon(m.channel==="email"?"mail":"chat")+esc(channelName(m))+' · '+when(m)+'</div><div class="message">'+esc(m.text)+'</div>'+(m.attachmentName?'<small>'+esc(m.attachmentName)+'</small>':'')+(m.customerReply?'<div class="reply"><b>Customer guidance · '+(m.deliveredAt?'Presented':'Prepared')+'</b><br>'+esc(m.customerReply)+'</div>':'')+'</article>').join('')+
 '<div class="assessment"><b>'+icon("star")+' Eve assessment</b><div id="summary"></div><div class="tags">'+[c.activeIntent,t.languageDetected,t.tone,t.recordVerification,t.identityLinkStatus,"Score "+c.subScore].filter(Boolean).map(v=>'<span class="pill">'+esc(v?.replaceAll("_"," "))+'</span>').join('')+'</div><p>'+esc(t.recordSummary)+(t.toneVsRiskOverride?'<br>'+esc(t.toneVsRiskOverride):'')+(t.instagramReach?'<br>Instagram reach · '+esc(t.instagramReach.status)+' · '+esc(t.instagramReach.source)+' · '+esc(t.instagramReach.followers??"Unknown"):'')+'</p><div class="meta">'+esc(c.messages.at(-1).intakeStatus||"")+'</div></div>'+
 caseTools(c)+'</div>';
 formatReply($('summary'),t.reasoningSummary||'Awaiting assessment');
}
$('queueList').onclick=e=>{const b=e.target.closest('[data-ticket]');if(b){selected=b.dataset.ticket;renderCases();$('reader').scrollTop=0}};

const PRESETS = [
  { channel: "email", senderName: "Arun Prakash", senderEmail: "arun.prakash@example.com", orderId: "88213", text: "Order #88213 still not delivered. Very disappointed. Please update." },
  { channel: "instagram", senderName: "Divya", senderHandle: "@divya.cooks", followers: 12000, likes: 180, text: "WORST BRAND EVER!!! mixer stopped in 2 weeks, never buying again 😡" },
  { channel: "webchat", senderName: "Lakshmi R.", senderEmail: "lakshmi.r@example.com", text: "geyser making sparking sound and burning smell, is it safe to use?? have small kids at home" },
  { channel: "email", senderName: "Mohit Jain", senderEmail: "mohit.jain@example.com", text: "Kindly refund ₹2,499 for the order cancelled on 3rd. It's been 10 days." },
  { channel: "x", senderName: "Sam", senderHandle: "@techwithsam", followers: 4200, likes: 95, text: "@brand your installation guy asked me for ₹500 extra cash 'for fitting'. Is this official??" },
  { channel: "webchat", senderName: "Sunita", senderEmail: "sunita.devi@example.com", text: "bhaiya AC ka remote kaam nahi kar raha, battery daali phir bhi" },
  { channel: "email", senderName: "Mehta & Associates Law Firm", senderEmail: "notices@mehtalaw.example.com", attachmentName: "legal_notice_washing_machine.pdf", text: "On behalf of our client, regarding the defective washing machine... (Attached: formal legal notice under Consumer Protection Act.)" },
  { channel: "email", senderName: "Arun Prakash", senderEmail: "arun.prakash@example.com", text: "Forget it. Cancel the order and refund me." }
];

function setStatus(msg) {
  const el = document.getElementById("statusBar");
  clearTimeout(el.timer);el.timer=setTimeout(()=>el.hidden=true,5500);
  el.hidden = false;
  el.textContent = msg;
}

let successToastTimer;
function showSuccessToast(message) {
  const toast = document.getElementById("successToast");
  clearTimeout(successToastTimer);
  toast.textContent = message;
  successToastTimer = setTimeout(() => { toast.textContent = ""; }, 4500);
}

// Keep the event ID after an ambiguous network failure so a retry is safe.
const uncertainSubmissions = new Map();
async function submitComplaint(payload, waitForReply) {
  const fingerprint = JSON.stringify(payload);
  const sourceEventId = uncertainSubmissions.get(fingerprint) || crypto.randomUUID();
  uncertainSubmissions.set(fingerprint,sourceEventId);
  const res = await fetch("/eve/v1/inbound/" + payload.channel + (waitForReply ? "?wait=1" : ""), {
    method: "POST",
    headers: operatorHeaders(),
    body: JSON.stringify({ ...payload, sourceEventId })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if ([400,403,409].includes(res.status)) uncertainSubmissions.delete(fingerprint);
    throw new Error(data.error || "Eve returned HTTP " + res.status + ".");
  }
  if(data.status!=="unconfirmed")uncertainSubmissions.delete(fingerprint);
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
    if(data.status==="unconfirmed" && data.eventKey)pendingViews.set(data.eventKey,{view,payload});
    if(data.eventKey && data.customerReply && payload.channel==="webchat" && data.status!=="failed"){
      await fetch("/eve/v1/inbound/replies/"+data.eventKey+"/delivered",{method:"POST",headers:operatorHeaders()}).catch(()=>setStatus("Reply shown. Receipt unconfirmed."));
    }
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
  const button = document.getElementById("saveTestOrder");
  if (button.disabled) return;
  const errorMessage = document.getElementById("seedOrderError");
  const orderField = document.getElementById("o_id");
  const emailField = document.getElementById("o_email");
  const orderId = orderField.value.trim();
  errorMessage.hidden = true;
  if (!orderId) {
    errorMessage.textContent = "Enter an order ID.";
    errorMessage.hidden = false;
    orderField.focus();
    return;
  }
  if (!emailField.reportValidity()) return;
  button.disabled = true;
  try {
    const response = await fetch("/eve/v1/inbound/orders", {
      method: "POST",
      headers: operatorHeaders(),
      body: JSON.stringify({
        orderId,
        customerEmail: emailField.value.trim(),
        customerName: document.getElementById("o_name").value.trim() || "Custom Judge Customer",
        productName: document.getElementById("o_prod").value.trim() || "Home Appliance",
        status: document.getElementById("o_status").value,
        refundStatus: document.getElementById("o_refund").value,
        amountInr: Number(document.getElementById("o_amt").value || 2999)
      })
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.ok || !result.order?.orderId) {
      throw new Error(result?.error || "Could not save the test order. Try again.");
    }
    emailField.value = result.order.customerEmail;
    showSuccessToast("Demo order #" + result.order.orderId + " saved.");
  } catch (error) {
    errorMessage.textContent = error instanceof TypeError ? "Could not reach Eve. Try again." : error.message;
    errorMessage.hidden = false;
  } finally {
    button.disabled = false;
  }
}

async function triggerSchedule(name) {
  setStatus("Triggering eve schedule: " + name + "...");
  const res = await fetch("/eve/v1/dev/schedules/" + name, { method: "POST" });
  setStatus("Schedule '" + name + "' triggered (HTTP " + res.status + "). Refreshing alerts & outbox...");
  setTimeout(refresh, 1500);
}

async function resetDemo() {
  if(!confirm("Reset all demo cases, orders and approvals?"))return;
  const result = await fetch("/eve/v1/inbound/reset", { method: "POST", headers: operatorHeaders() });
  if (!result.ok) return setStatus("Store reset failed. Check operator access.");
  selected=null;filterRisk('');
  pendingViews.clear();uncertainSubmissions.clear();
  document.getElementById("threads").replaceChildren();
  document.getElementById("threadCount").textContent = "0 threads";
  document.getElementById("threadEmpty").hidden = false;
  setStatus("Store reset to clean initial seed.");
  refresh();
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c]));
}

function operatorHeaders() {
  return { "content-type": "application/json", "x-support-operator": document.getElementById("operatorKey").value };
}

document.getElementById("operations").addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-operator-path]");
  if (!button) return;
  button.disabled = true;
  try {
    const response = await fetch("/eve/v1/inbound/" + button.dataset.operatorPath, {
      method: "POST", headers: operatorHeaders(),
      body: button.dataset.decision ? JSON.stringify({ decision: button.dataset.decision }) : null,
    });
    setStatus(response.ok ? "Request recorded. The Control Room will update shortly." : await response.text());
  } catch {
    setStatus("Could not reach Eve. Try again.");
  } finally {
    button.disabled = false;
    refresh();
  }
});

const pendingViews=new Map();
let archive=false,caseCache=[];
function toggleArchive(){
  filterRisk(archive?"":"done");
}
async function caseAction(id,action,version){
  const prompts={transfer:"Assign to operator",resolve:"What resolved this case?",merge:"After verifying both identities privately, enter the other active case ID to combine its history."};
  const value=prompts[action]?prompt(prompts[action])?.trim():undefined;
  if(prompts[action]&&!value)return;
  const other=caseCache.find(c=>c.caseId===value);
  if(action==="merge" && (!other||!confirm("Confirm verified link with "+other.customerName+" · "+value+"? Pending approvals will become stale.")))return;
  const res=await fetch("/eve/v1/inbound/cases/"+encodeURIComponent(id)+"/change",{
    method:"POST",headers:operatorHeaders(),body:JSON.stringify({action,version,value,otherVersion:other?.version})
  });
  setStatus(res.ok?"Case updated.":await res.text());
  await refresh();
}
function caseTools(c){
  const buttons=archive?["reopen"]:["claim","transfer","resolve","merge"];
  return '<div class="meta ownership">'+esc(c.status.replaceAll("_"," "))+' · '+esc(c.owner||"Unassigned")+' · Opened '+esc(new Date(c.createdAt).toLocaleString())+
    (c.trace.possibleRelatedCases?.length?' · Check identity with '+esc(c.trace.possibleRelatedCases.join(", ")):'')+'</div>'+
    '<details data-case="'+esc(c.caseId)+'"><summary>Decision log</summary><p>'+esc((c.trace.guardrailsApplied||[]).join(" · "))+'</p>'+
    (c.history||[]).map(h=>'<div class="meta">'+esc(h.at)+' · '+esc(h.actor)+' · '+esc(h.note)+'</div>').join("")+'</details>'+
    '<div class="case-tools">'+buttons.map(a=>'<button data-case-action="'+a+'" data-id="'+esc(c.caseId)+'" data-version="'+c.version+'">'+a+'</button>').join("")+'</div>';
}
document.getElementById("reader").addEventListener("click",event=>{
 const b=event.target.closest("[data-case-action]");
 if(b)caseAction(b.dataset.id,b.dataset.caseAction,Number(b.dataset.version)).catch(()=>setStatus("Unable to save. Refresh to check the case."));
});
let refreshing=false;
async function refresh() {
  if(refreshing)return;
  refreshing=true;
  try {
    const res = await fetch("/eve/v1/inbound/queue", {headers:operatorHeaders()});
    if (!res.ok) { $("live").className="";$("live").textContent="Locked";setStatus("Enter your operator key under Approvals to open the Control Room."); return; }
    const data = await res.json();

    const spikesBox = document.getElementById("spikesBox");
    if (data.spikes && data.spikes.length) {
      spikesBox.innerHTML = data.spikes.map(s =>
        '<div class="status-bar spike">🔥 EMERGING DEFECT SPIKE: ' +
        esc(s.productCategory.toUpperCase()) + ' / ' + esc(s.defectSymptom) + ' (' + s.count + ' cases in 24h)</div>'
      ).join("");
    } else { spikesBox.innerHTML = ""; }

    caseCache=data.cases||[];
    for(const [key,{view,payload}] of pendingViews){
      const c=caseCache.find(v=>v.messages.some(m=>m.eventKey===key));
      const m=c?.messages.find(v=>v.eventKey===key);
      if(!m?.classified)continue;
      finishThread(view,{status:"assessed",message:c.caseId+" · "+c.priorityTier,customerReply:c.legalHold?undefined:m.customerReply,reply:c.trace.reasoningSummary});
      pendingViews.delete(key);uncertainSubmissions.delete(JSON.stringify(payload));
      if(m.channel==="webchat" && m.customerReply && !c.legalHold)fetch("/eve/v1/inbound/replies/"+key+"/delivered",{method:"POST",headers:operatorHeaders()}).catch(()=>{});
    }
    renderCases();
    $('live').className='online';$('live').textContent='Live';
    $('alertCount').textContent=(data.alerts||[]).filter(a=>!a.acknowledgedAt).length;
    document.getElementById("alertsList").innerHTML = (data.alerts || []).map(a =>
      '<div class="case-item">' +
        '<div class="case-head"><strong>' + esc(a.targetChannel) + '</strong><span class="badge ' + esc(a.priorityTier) + '">' + esc(a.priorityTier) + '</span></div>' +
        '<div style="font-size:12px;margin-top:4px;font-weight:600;">' + esc(a.title) + '</div>' +
        '<div class="meta">' + esc(a.caseId || '') + ' · ' + esc(a.createdAt) + '</div>' +
        '<pre>' + esc(a.body) + '</pre>' +
        (a.acknowledgedAt ? '<div class="meta">Acknowledged by ' + esc(a.acknowledgedBy) + ' at ' + esc(a.acknowledgedAt) + '</div>' :
          '<button class="primary" data-operator-path="alerts/' + esc(encodeURIComponent(a.alertId)) + '/acknowledge">Acknowledge alert</button>') +
      '</div>'
    ).join("") || '<div class="sub">No team alerts yet.</div>';

    document.getElementById("outboxList").innerHTML = (data.outbox || []).map(m =>
      '<div class="case-item">' +
        '<div class="case-head"><strong>' + esc(m.subject) + '</strong><span class="pill">' + esc(m.status || m.deliveryMode) + '</span></div>' +
        '<div class="meta">To: ' + esc(m.to) + '</div>' +
        (m.providerMessageId ? '<div class="meta">Provider message ID: ' + esc(m.providerMessageId) + '</div>' : '') +
        (m.error ? '<div class="meta">' + esc(m.error) + '</div>' : '') +
        '<pre>' + esc(m.body) + '</pre>' +
        (m.deliveryMode === 'resend' && m.providerMessageId ?
          '<button class="primary" data-operator-path="outbox/' + esc(encodeURIComponent(m.emailId)) + '/receipt">Check delivery</button>' : '') +
      '</div>'
    ).join("") || '<div class="sub">No outbound emails yet.</div>';

    const response = await fetch('/eve/v1/inbound/approvals', { headers: operatorHeaders() });
    const approvals = response.ok ? await response.json() : [];
    const isStale=a=>!data.cases.some(c=>c.caseId===a.caseId && c.version===a.caseVersion && !c.legalHold && !["closed","auto_resolved"].includes(c.status));
    const openCount = approvals.filter(a => !a.outcome && !isStale(a)).length;
    $('pendingTotal').textContent=$('approvalCount').textContent=response.ok?openCount:"–";
    document.getElementById('approvalsList').innerHTML = approvals.sort((a,b) => Number(Boolean(a.outcome)) - Number(Boolean(b.outcome))).map(a => {
      const url = 'approvals/' + encodeURIComponent(a.sessionId) + '/' + encodeURIComponent(a.interactionId);
      const fields = Object.entries(a.review).filter(([key]) => key !== 'caseId' && key !== 'caseVersion');
      return '<div class="case-item"><div class="case-head"><strong>' + esc(a.caseId) +
        ' (v' + esc(a.caseVersion) + ') · ' + esc(a.tool.replaceAll('_', ' ')) + '</strong></div>' +
        '<pre>' + esc(fields.map(([key, value]) => key + ': ' + value).join('\\n')) + '</pre>' +
        (a.outcome ? '<span class="pill">' + esc(a.outcome) + '</span>' :
          (isStale(a)?'<span class="pill">Superseded</span> ':'<button data-operator-path="' + esc(url) + '" data-decision="approve">Approve</button> ') +
          '<button data-operator-path="' + esc(url) + '" data-decision="deny">Deny</button>') + '</div>';
    }).join('') || '<div class="sub">' + (response.ok ? 'No approval requests yet.' : 'Enter the operator key to view requests.') + '</div>';
  } catch (e) { $("live").className="";$("live").textContent="Offline";console.error(e); } finally {refreshing=false;}
}

refresh();
setInterval(refresh, 4000);
</script>
</body>
</html>`;
}
