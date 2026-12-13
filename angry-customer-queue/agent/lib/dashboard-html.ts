import { dashboardStyles } from "./dashboard-styles.js";
import { dashboardThreadScript } from "./dashboard-threads.js";

export function renderControlRoomHtml(demoMode = false, showDemoAdmin = false, preview = false): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>QueueGuard AI | Support Control Room</title>
  <style>${dashboardStyles}</style>
</head>
<body>
<aside id="rail">
<div class="logo"><svg width="32" height="32" viewBox="0 0 32 32" fill="none"><rect width="32" height="32" rx="10" fill="#6846ee"/><path d="M6 12l10-6 10 6-10 6z" fill="white"/><path d="M7 17l9 5 9-5M7 22l9 5 9-5" stroke="white" stroke-width="2" stroke-linecap="round"/></svg><b>QueueGuard AI</b></div>
<nav>
<small>Workspace</small>
<button data-view="casesPanel" aria-current="page" data-icon="inbox">Priority queue <i id="caseCount"></i></button>
<button data-view="conversation" data-icon="chat">Conversations</button>
<button data-view="alertsPanel" data-icon="bell">Team alerts <i id="alertCount"></i></button>
<button data-view="approvalsPanel" data-icon="check">Approvals <i id="approvalCount"></i></button>
<button data-view="outboxPanel" data-icon="mail">Email outbox</button>
<small>Demo tools</small>
<button data-view="samples" data-icon="grid">Sample complaints</button>
${!showDemoAdmin && !demoMode ? "" : '<button data-view="orders" data-icon="box">Demo orders</button>'}
${preview ? "" : `<small>Schedules</small>
<button data-icon="clock" onclick="triggerSchedule('sla-sweep')">Run SLA sweep</button>
<button data-icon="shield" onclick="triggerSchedule('p0-acknowledgement')">Check P0 alerts</button>
<button data-icon="chart" onclick="triggerSchedule('daily-product-digest')">Run EOD digest</button>`}
</nav>
${!showDemoAdmin && !demoMode ? "" : '<button onclick="resetDemo()" data-icon="reset">Reset store</button>'}
<footer><span class="avatar">SL</span><div><b>Support Lead</b><div class="meta">Customer support</div></div></footer>
</aside>
<button id="shade" aria-label="Close navigation" onclick="toggleRail()"></button>
<main id="operations">
<header><button id="menu" aria-label="Toggle navigation" onclick="toggleRail()" data-icon="panel"></button><div class="crumb"><strong><span>QueueGuard AI · </span>Support Control Room</strong><div>Urgency over anger. Risk over arrival time.</div></div><b id="crumb">Priority queue</b><time id="date"></time><span id="live">Connecting</span></header>
<div class="page">${preview ? '<div class="sub">Public demo · Rule-based triage with fictional orders. No Gemini calls or external actions. Use fictional details. Reload to reset.</div>' : ""}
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
<section class="card list"><div class="case-head"><h2 id="listTitle">All cases</h2><span id="shownCount" class="meta"></span><button id="archive" onclick="toggleArchive()">Show resolved</button><button id="moreCases" hidden onclick="showMore()">Show more</button></div>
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
          <section class="card view" id="approvalsPanel" aria-label="Approvals" hidden><h2>Review requested actions</h2>${demoMode ? '<p class="sub">Demo · Public replies and email are simulated. Finance approval and admin actions require named credentials.</p>' : '<label>Operator key <input id="operatorKey" type="password" autocomplete="off" placeholder="Required"></label> <button class="primary" onclick="refresh()">Load approvals</button>'}<div class="record-list" id="approvalsList" aria-live="polite"></div></section>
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
        <p class="sub" id="o_email_help">Use fictional details. Leave email blank to generate one. After saving, try the same name and email, then change one to test a mismatch.</p>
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
        <button id="tryOrder" class="submit" hidden>Raise complaint for saved order</button>
        <p id="seedOrderError" class="form-error" role="alert" hidden></p>
        </div>
      </section>
</div></main>
<dialog id="emailDialog" aria-labelledby="emailTitle">
  <form id="emailForm" class="scroll-area">
    <h2 id="emailTitle">Review critical email</h2>
    <p id="emailTo" class="meta"></p>
    <label for="emailSubject">Subject</label>
    <input id="emailSubject" required maxlength="200">
    <label for="emailBody">Message</label>
    <textarea id="emailBody" rows="10" required maxlength="10000"></textarea>
    <p id="emailError" class="form-error" role="alert"></p>
    <div class="email-actions">
      <button type="button" id="emailCancel">Cancel</button>
      <button type="submit" value="deny" formnovalidate>Deny</button>
      <button type="submit" value="save">Save draft</button>
      <button type="submit" class="primary" value="approve">Approve &amp; send</button>
    </div>
  </form>
</dialog>
<dialog id="mergeDialog" aria-labelledby="mergeTitle">
  <form id="mergeForm">
    <h2 id="mergeTitle">Force merge</h2>
    <p id="mergeDestination"></p>
    <label for="mergeLookup">Other active case ID or order ID</label>
    <input id="mergeLookup" list="mergeOptions" placeholder="CASE-1002 or #88213" autocomplete="off" aria-describedby="mergeMatch" autofocus>
    <datalist id="mergeOptions"></datalist>
    <p id="mergeMatch" role="status"></p>
    <label id="mergeConsent" hidden><input type="checkbox" id="mergeVerified"> I verified both identities privately. I understand pending approvals will become stale.</label>
    <p id="mergeError" class="form-error" role="alert"></p>
    <div class="merge-actions"><button type="button" id="mergeCancel">Cancel</button><button class="primary" id="mergeSubmit">Force merge</button></div>
  </form>
</dialog>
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
            <label for="c_followers">Unverified followers (display only)</label>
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
 panel:"M2 4h20v16H2zM9 4v16",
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
 const nextArchive=value==="done";
 if(nextArchive!==archive){archive=nextArchive; historyLimit=archive?100:0; revision=-1;void refresh();}
 $('risk').value=archive?"":value;$('search').value="";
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
 $('doneTotal').textContent=dashboard.archived??0;
 $('urgentTotal').textContent=active.filter(c=>!c.tierRank).length;
 const rows=all.filter(c=>done(c)===archive && (!$('risk').value||String(c.tierRank)===$('risk').value) && (!q||[c.caseId,c.customerName,c.orderId,c.customerEmail,...c.messages.map(m=>m.text)].join(' ').toLowerCase().includes(q)));
 const risk=$('risk').value;
 $('listTitle').textContent=archive?'Resolved cases':'All cases';
 Array.from($('stats').children).forEach((tab,i)=>{
 const current=archive?3:risk==="0"?1:risk?-1:0;
 if(i!==2)tab.setAttribute('aria-pressed',String(i===current));
 });
 $('shownCount').textContent=Math.min(rows.length,displayLimit)+' of '+rows.length+' shown';
 $('moreCases').hidden=rows.length<=displayLimit && (!archive || historyLimit>=(dashboard.archived??0));
 const current=rows.find(c=>c.caseId===selected)||rows[0];
 selected=current?.caseId;
 const html=rows.slice(0,displayLimit).map(c=>{
 const m=c.messages.at(-1);
 return '<button class="ticket" data-ticket="'+esc(c.caseId)+'" aria-pressed="'+(c===current)+'">'+face(c.customerName)+'<div><div class="case-head"><b>'+esc(c.customerName)+'</b><time>'+when(m)+'</time></div><div class="snippet">'+esc(m.text)+'</div><div class="tags">'+badge(c)+esc(channelName(m))+' <span>·</span> '+esc(c.caseId)+'</div></div></button>'
 }).join('')||'<p class="empty">No matching cases</p>';
 if(list.dataset.html!==html){list.innerHTML=html;list.dataset.html=html}
 const c=current;
 if(!c){reader.innerHTML='<div class="empty">Select a case to view its conversation.</div>';reader.dataset.key='';return}
 const draft=dashboard.approvals.find(a=>a.sessionId==="critical-email" && a.caseId===c.caseId && a.caseVersion===c.version);
 const key=JSON.stringify([c,draft,dashboard.approvalAccess?.review]);
 if(reader.dataset.key===key)return;
 if(reader.dataset.id!==c.caseId)reader.scrollTop=0;
 reader.dataset.id=c.caseId;
 reader.dataset.key=key;
 const t=c.trace;
 reader.innerHTML='<div class="case-head person">'+face(c.customerName)+'<div><h2>'+esc(c.customerName)+'</h2><div class="meta">'+esc(c.caseId)+' · '+(c.orderId?'Order #'+esc(c.orderId):'No order number')+'</div></div>'+badge(c)+'</div>'+
 (c.legalHold?'<strong class="badge P0_LEGAL">Legal hold · No customer contact</strong>':'')+
 (c.tierRank===0?(draft?emailCard(draft,false,false,dashboard.approvalAccess?.review===true):'<p class="sub">No email draft available. Check the recipient and any unresolved case conflicts.</p>'):'')+
 '<div class="reader-body"><h3>Conversation <span>'+c.messages.length+'</span></h3>'+
 c.messages.map(m=>'<article><div class="meta">'+icon(m.channel==="email"?"mail":"chat")+esc(channelName(m))+' · '+when(m)+'</div>'+(m.autoMergeReason?'<span class="pill">Auto-merged · '+esc(m.autoMergeReason)+'</span>':'')+'<div class="message">'+esc(m.text)+'</div>'+(m.audience==="public"&&m.sourceId?'<small>Source · '+esc(m.sourceId)+'</small>':'')+(m.attachmentName?'<small>'+esc(m.attachmentName)+'</small>':'')+(m.safetyDraft&&m.audience==="public"&&!c.legalHold?'<p>Safety draft · requires approval · '+esc(m.safetyDraft)+'</p>':'')+(m.customerReply?'<div class="reply"><b>Customer guidance · '+(m.deliveredAt?'Presented':'Prepared')+'</b><br>'+esc(m.customerReply)+'</div>':'')+'</article>').join('')+
 '<div class="assessment"><b>'+icon("star")+' ' + (publicPreview?'Rule-based assessment':'Eve assessment') + '</b><div id="summary"></div><div class="tags">'+[c.activeIntent,t.languageDetected,t.tone,t.recordVerification,t.identityLinkStatus,"Score "+c.subScore].filter(Boolean).map(v=>'<span class="pill">'+esc(v?.replaceAll("_"," "))+'</span>').join('')+'</div><p>'+esc(t.recordSummary)+(t.toneVsRiskOverride?'<br>'+esc(t.toneVsRiskOverride):'')+(t.socialReach?'<br>Social reach · '+esc(t.socialReach.status)+' · '+esc(t.socialReach.source)+' · '+esc(t.socialReach.followers??"Unknown"):'')+'</p><div class="meta">'+esc(c.messages.at(-1).intakeStatus||"")+'</div></div>'+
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
  { channel: "email", senderName: "Arun Prakash", senderEmail: "arun.prakash@example.com", orderId: "88213", text: "Forget it. Cancel the order and refund me." }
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
  const res = await dashboardRequest("/eve/v1/inbound/" + payload.channel + (waitForReply ? "?wait=1" : ""), {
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
    if(data.autoMergeReason) showSuccessToast("Auto-merged into "+data.caseId+" · "+data.autoMergeReason);
    if(data.status==="unconfirmed" && data.eventKey)pendingViews.set(data.eventKey,{view,payload});
    if(data.eventKey && data.customerReply && payload.channel==="webchat" && data.status!=="failed"){
      await dashboardRequest("/eve/v1/inbound/replies/"+data.eventKey+"/delivered",{method:"POST",headers:operatorHeaders()}).catch(()=>setStatus("Reply shown. Receipt unconfirmed."));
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
  const senderName = document.getElementById("c_name").value.trim() || undefined;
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
    const response = await dashboardRequest("/eve/v1/inbound/orders", {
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
    $("o_name").value = result.order.customerName;
    $("tryOrder").hidden = false;
    $("tryOrder").textContent = "Raise complaint for #" + result.order.orderId;
    $("tryOrder").onclick = () => {
      $("c_channel").value = "webchat";
      $("c_name").value = result.order.customerName;
      $("c_handle").value = result.order.customerEmail;
      $("c_order").value = result.order.orderId;
      openCompose();
    };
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
  const res = await dashboardRequest("/eve/v1/dev/schedules/" + name, { method: "POST" });
  setStatus("Schedule '" + name + "' triggered (HTTP " + res.status + "). Refreshing alerts & outbox...");
  setTimeout(refresh, 1500);
}

async function resetDemo() {
  if ($("saveTestOrder").disabled) return setStatus("Wait for the order to finish saving before resetting.");
  if(!confirm("Reset all demo cases, orders and approvals?"))return;
  const result = await dashboardRequest("/eve/v1/inbound/reset", { method: "POST", headers: operatorHeaders() });
  if (!result.ok) return setStatus("Store reset failed. Check operator access.");
  revision=-1;
  selected=null;filterRisk('');
  for (const field of document.querySelectorAll("#orders input, #composer input, #composer textarea"))
    field.value=field.defaultValue;
  for (const field of document.querySelectorAll("#orders select, #composer select")) field.selectedIndex=0;
  $("tryOrder").hidden=true;
  $("tryOrder").onclick=null;
  $("tryOrder").textContent="Raise complaint for saved order";
  $("seedOrderError").hidden=true;
  pendingViews.clear();uncertainSubmissions.clear();
  document.getElementById("threads").replaceChildren();
  document.getElementById("threadCount").textContent = "0 threads";
  document.getElementById("threadEmpty").hidden = false;
  showSuccessToast("Demo reset. Temporary orders cleared.");
  refresh();
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c]));
}

const demoMode = ${JSON.stringify(demoMode)};
function emailCard(a,stale,previewBody=false,canReview=true){
  const r=a.review;
  return '<div class="case-item"><div class="case-head"><strong>'+esc(a.caseId)+' · '+(a.tool==='critical_team_email'?'Internal follow-up':'Customer email')+'</strong>'+
    '<span class="pill">'+esc(a.outcome || (stale?"Superseded":canReview?"Awaiting approval":"Reviewer required"))+'</span></div>'+
    '<div class="meta">To '+esc(r.toEmail)+'</div><p>'+esc(r.subject)+'</p>'+
    (previewBody?'<pre>'+esc(r.body)+'</pre>':'')+
    (a.outcome || stale || !canReview?'<span class="meta">'+esc(a.decidedBy||"")+'</span>':
    '<button class="primary" data-email-review="'+esc(a.interactionId)+'">Review &amp; edit email</button>')+'</div>';
}
document.addEventListener("click",e=>{
  const button=e.target.closest("[data-email-review]");
  if(!button)return;
  const a=dashboard.approvals.find(v=>v.interactionId===button.dataset.emailReview);
  if(!a||a.outcome)return;
  const dialog=$("emailDialog"), form=$("emailForm"), error=$("emailError");
  $("emailTitle").textContent=(a.tool==="critical_team_email"?"Internal follow-up · ":"Customer email · ")+a.caseId;
  $("emailTo").textContent="To "+a.review.toEmail+(demoMode?" · Demo outbox only":"");
  $("emailSubject").value=a.review.subject;
  $("emailBody").value=a.review.body;
  error.textContent="";
  let busy=false;
  $("emailCancel").onclick=()=>dialog.close();
  dialog.oncancel=event=>{if(busy)event.preventDefault()};
  form.onsubmit=async event=>{
    event.preventDefault();
    if(busy)return;
    const decision=event.submitter?.value || "save";
    const subject=$("emailSubject").value.trim(), body=$("emailBody").value.trim();
    if(decision!=="deny"&&(!subject||!body))return error.textContent="Enter a subject and message.";
    busy=true;
    for(const el of form.elements)el.disabled=true;
    error.textContent=decision==="approve"?"Submitting approved email…":"";
    try{
      const res=await dashboardRequest("/eve/v1/inbound/approvals/critical-email/"+encodeURIComponent(a.interactionId),{
        method:"POST",headers:operatorHeaders(),body:JSON.stringify({decision,subject,body,draftVersion:a.draftVersion})
      });
      if(!res.ok){error.textContent=await res.text();return;}
      const result=await res.json();
      dialog.close();
      await refresh();
      if(decision==="approve"){
        selectSection("outboxPanel");
        $("outboxPanel").scrollTop=0;
        if(result.status==="failed")setStatus("Delivery failed. Check the outbox for details.");
        else showSuccessToast(result.status==="demo_outbox"?"Approved and added to the demo outbox.":"Approved email accepted by the provider.");
      }else showSuccessToast(decision==="save"?"Draft saved for approval.":"Email denied. Nothing sent.");
    }catch{error.textContent="Could not confirm the result. Check Approvals and the outbox before retrying.";}
    finally{busy=false;for(const el of form.elements)el.disabled=false;}
  };
  dialog.showModal();
});
function operatorHeaders() {
  return { "content-type": "application/json", "x-support-operator": demoMode ? "local-demo" : document.getElementById("operatorKey").value };
}

document.getElementById("operations").addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-operator-path]");
  if (!button) return;
  button.disabled = true;
  try {
    const response = await dashboardRequest("/eve/v1/inbound/" + button.dataset.operatorPath, {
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

const publicPreview=${JSON.stringify(preview)};
let demoEvents=[],previewQueue,previewTail=Promise.resolve();
function dashboardRequest(url,options={}){
 if(!publicPreview)return fetch(url,options);
 const run=async()=>{
   const path=url.split("?")[0].slice("/eve/v1/inbound/".length);
   if(path.startsWith("replies/"))return new Response(null,{status:204});
   const read=path==="changes";
   if(read&&previewQueue)return Number(new URL(url,location.href).searchParams.get("since"))===previewQueue.revision?new Response(null,{status:204}):Response.json(previewQueue);
   const next=path==="reset"?[]:read?demoEvents:demoEvents.concat({path,at:new Date().toISOString(),body:options.body?JSON.parse(options.body):null});
   const res=await fetch("/eve/v1/inbound/preview/session",{method:"POST",headers:{"Content-Type":"application/json","x-queue-preview":"1"},body:JSON.stringify(next),signal:options.signal});
   if(!res.ok)return res;
   const snapshot=await res.json();
   demoEvents=next;previewQueue=snapshot.queue;
   return Response.json(read?previewQueue:snapshot.result);
 };
 const task=previewTail.then(run);
 previewTail=task.catch(()=>{});
 return task;
}
const pendingViews=new Map();
let archive=false,caseCache=[];
function toggleArchive(){
  filterRisk(archive?"":"done");
}
function mergeTarget(cases,id,raw){
  const key=raw.trim().replace(/^#/,"").toUpperCase();
  const active=cases.filter(c=>c.messages.length && !["closed","auto_resolved"].includes(c.status));
  if(!key)return {error:"Enter another active case ID or order ID."};
  const direct=active.find(c=>c.caseId.toUpperCase()===key);
  if(direct?.caseId===id)return {error:"This case is already open. Choose a different case."};
  if(direct)return {other:direct};
  const orders=active.filter(c=>[c.orderId,...c.messages.map(m=>m.orderIdHint)].some(v=>v && v.replace(/^#/,"").toUpperCase()===key));
  const matches=orders.filter(c=>c.caseId!==id);
  if(matches.length===1)return {other:matches[0]};
  if(matches.length>1)return {error:"Several cases share this order. Enter a case ID from "+matches.map(c=>c.caseId).join(", ")+"."};
  return {error:orders.length?"Only the current case has that order ID. Choose another case.":"No active case found. Check the case ID or order ID and try again."};
}
function openMerge(current,version){
  if(!current || current.version!==version)return setStatus("Case changed. Refresh and try again.");
  const dialog=$("mergeDialog"),form=$("mergeForm"),lookup=$("mergeLookup"),submit=$("mergeSubmit");
  const describe=c=>c.caseId+" · "+c.customerName+(c.orderId?" · Order #"+c.orderId:"");
  const candidates=caseCache.slice();
  form.reset();
  const label="Force merge";
  $("mergeTitle").textContent=submit.textContent=label;
  $("mergeOptions").replaceChildren(...candidates.filter(c=>c.caseId!==current.caseId && c.messages.length && !["closed","auto_resolved"].includes(c.status)).map(c=>new Option(describe(c),c.caseId)));
  let target,keep,busy=false;
  function match(){
    const {other,error}=mergeTarget(candidates,current.caseId,lookup.value);
    keep=other?.orderId && !current.orderId ? other : current;
    target=keep===current ? other : current;
    const ids=new Set([current,other].filter(Boolean).flatMap(c=>[c.orderId,...c.messages.map(m=>m.orderIdHint)]).filter(Boolean));
    const conflict=ids.size>1;
    $("mergeDestination").textContent=other && !conflict
      ? "Keep "+describe(keep)+(keep!==current?" (registered order).":".")
      : "Select another case. If only one case has a linked order, it stays open.";
    $("mergeError").textContent="";
    $("mergeVerified").checked=false;
    $("mergeConsent").hidden=!other || conflict;
    $("mergeMatch").textContent=conflict?"Cannot merge cases with different order IDs.":other?"Add history from "+describe(target):error;
    $("mergeMatch").className=other&&!conflict?"":lookup.value?"form-error":"sub";
    submit.disabled=!other || conflict;
  }
  match();
  lookup.oninput=match;
  $("mergeCancel").onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(busy)e.preventDefault();};
  form.onsubmit=async e=>{
    e.preventDefault();
    if(busy || !target || submit.disabled)return;
    const error=$("mergeError");
    if(!$("mergeVerified").checked)return error.textContent="Verify both identities and tick the confirmation box first.";
    busy=true;
    for(const control of form.elements)control.disabled=true;
    error.textContent="";
    submit.textContent="Merging…";
    try{
      const result=await dashboardRequest("/eve/v1/inbound/cases/"+encodeURIComponent(keep.caseId)+"/change",{
        method:"POST",headers:operatorHeaders(),signal:AbortSignal.timeout(15000),
        body:JSON.stringify({action:"merge",force:true,version:keep.version,value:target.caseId,otherVersion:target.version})
      });
      if(!result.ok){
        error.textContent=(await result.text()) || "Merge failed. Refresh the queue and try again.";
        return;
      }
      dialog.close();
      selected=keep.caseId;
      showSuccessToast("Force-merged "+target.caseId+" into "+keep.caseId+".");
      await refresh();
    }catch{
      error.textContent="Merge unconfirmed. Check the queue before trying again.";
    }finally{
      busy=false;
      for(const control of form.elements)control.disabled=false;
      submit.textContent=label;
    }
  };
  dialog.showModal();
}
async function caseAction(id,action,version){
  const current=caseCache.find(c=>c.caseId===id);
  if(action==="force merge")return openMerge(current,version);
  let messageId;
  if(["dismiss","release","assess"].includes(action)){
    const candidates=current.messages.filter(m=>action==="assess"?m.eventKey&&!m.classified:m.incident?.[action==="dismiss"?"safety":"legal"]);
    const index=candidates.length===1?0:Number(prompt("Select the report number\\n"+candidates.map((m,i)=>(i+1)+". "+m.text.slice(0,90)).join("\\n")))-1;
    messageId=candidates[index]?.id;
    if(!messageId)return;
  }
  const prompts={assess:"Record your assessment after reviewing this message. Existing incident flags stay active.",chronology:"Confirm that the displayed message order is correct. Record the evidence, or cancel and request a fresh customer confirmation.",release:"Why is this legal hold incorrect?",dismiss:"Why is this safety flag a false positive?",transfer:"Assign to operator",resolve:"What resolved this case?"};
  const value=prompts[action]?prompt(prompts[action])?.trim():undefined;
  if(prompts[action]&&!value)return;
  const res=await dashboardRequest("/eve/v1/inbound/cases/"+encodeURIComponent(id)+"/change",{
    method:"POST",headers:operatorHeaders(),body:JSON.stringify({action,version,value,messageId})
  });
  setStatus(res.ok?"Case updated.":await res.text());
  await refresh();
}
function caseTools(c){
  const buttons=archive?["reopen"]:["claim","transfer","resolve","force merge",...(c.priorityTier==="P0_SAFETY"?["dismiss"]:[]),...(c.legalHold?["release"]:[]),...(c.orderingConflict?["chronology"]:[]),...(c.messages.some(m=>m.eventKey&&!m.classified)?["assess"]:[])];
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
let refreshing=false,revision=-1,historyLimit=0,displayLimit=100;
let dashboard={cases:[],alerts:[],outbox:[],approvals:[],spikes:[]};
function showMore(){
  displayLimit+=100;
  if(archive){historyLimit+=100;revision=-1;void refresh();}
  renderCases();
}
function rankCases(a,b){
  return a.tierRank-b.tierRank || Number(b.priorityTier==="P1_FRAUD")-Number(a.priorityTier==="P1_FRAUD") ||
   b.subScore-a.subScore || Number(!!a.owner)-Number(!!b.owner) || Date.parse(a.createdAt)-Date.parse(b.createdAt);
}
$('operatorKey')?.addEventListener("input",()=>{revision=-1;caseCache=[];renderCases();});

async function refresh() {
  if(refreshing)return;
  refreshing=true;
  try {
    const cursor=revision,limit=historyLimit,headers=operatorHeaders();
    const res = await dashboardRequest("/eve/v1/inbound/changes?since="+cursor+"&history="+limit, {headers,cache:"no-store"});
    if(cursor!==revision||limit!==historyLimit||headers["x-support-operator"]!==operatorHeaders()["x-support-operator"])return;
    if(res.status===204){$("live").textContent=publicPreview?"Demo":"Live";$("live").className="online";return;}
    if (!res.ok && ![401,403].includes(res.status)) throw new Error("Queue unavailable ("+res.status+")");
    if (!res.ok) { revision=-1;caseCache=[];dashboard={cases:[],alerts:[],outbox:[],approvals:[],spikes:[]};renderCases();
      $("pendingTotal").textContent=$("approvalCount").textContent=0;
      for(const id of ["alertsList","approvalsList","outboxList","spikesBox"])$(id).textContent="";
      $("live").className="";$("live").textContent="Locked";setStatus(demoMode ? "Demo session ended. Refresh this page to reconnect." : "Enter your operator key under Approvals to open the Support Control Room."); return; }
    const patch=await res.json();
    if(cursor!==revision||limit!==historyLimit||headers["x-support-operator"]!==operatorHeaders()["x-support-operator"])return;
    const changed=new Set(patch.changes);
    const cases=patch.reset?patch.cases:dashboard.cases.filter(c=>!changed.has(c.caseId)).concat(patch.cases);
    const data={...dashboard,...patch,cases:cases.sort(rankCases)};
    dashboard=data;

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
      if(m.channel==="webchat" && m.customerReply && !c.legalHold)dashboardRequest("/eve/v1/inbound/replies/"+key+"/delivered",{method:"POST",headers:operatorHeaders()}).catch(()=>{});
    }
    renderCases();
    $('live').className='online';$('live').textContent=publicPreview?'Demo':'Live';
    $('alertCount').textContent=(data.alerts||[]).filter(a=>!a.acknowledgedAt).length;
    document.getElementById("alertsList").innerHTML = (data.alerts || []).map(a =>
      '<div class="case-item">' +
        '<div class="case-head"><strong>' + esc(a.targetChannel==="#nandini-triage"?"Support Lead":a.targetChannel) + '</strong><span class="badge ' + esc(a.priorityTier) + '">' + esc(a.priorityTier) + '</span></div>' +
        '<div style="font-size:12px;margin-top:4px;font-weight:600;">' + esc(a.title) + '</div>' +
        '<div class="meta">' + esc(a.caseId || '') + ' · ' + esc(a.createdAt) + '</div>' +
        '<pre>' + esc(a.body) + '</pre>' +
        (a.attempts>=5&&!a.deliveredToSlack&&!a.acknowledgedAt&&!data.outbox.some(m=>m.emailId===a.emailId&&["provider_accepted","delivered","demo_outbox"].includes(m.status))?'<strong>Delivery failed after five attempts. Contact the team directly.</strong>':'')+
        (a.acknowledgedAt ? '<div class="meta">Acknowledged by ' + esc(a.acknowledgedBy) + ' at ' + esc(a.acknowledgedAt) + '</div>' :
          '<button class="primary" data-operator-path="alerts/' + esc(encodeURIComponent(a.alertId)) + '/acknowledge">Acknowledge alert</button>') +
      '</div>'
    ).join("") || '<div class="sub">No team alerts yet.</div>';

    const approvals = data.approvals;
    const isStale=a=>!data.cases.some(c=>c.caseId===a.caseId && c.version===a.caseVersion &&
      (!c.legalHold || a.tool==="critical_team_email") && !c.orderingConflict && !["closed","auto_resolved"].includes(c.status));
    const drafts=approvals.filter(a=>a.sessionId==="critical-email" && !a.outcome && !isStale(a));
    const draftList=drafts.length?'<h3>Awaiting approval ('+drafts.length+')</h3>'+
      drafts.map(a=>emailCard(a,false,true,data.approvalAccess?.review===true)).join(""):'';
    const deliveryList=(data.outbox || []).slice().sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)).map(m =>
      '<div class="case-item">' +
        '<div class="case-head"><strong>' + esc(m.subject) + '</strong><span class="pill">' + esc(m.status || m.deliveryMode) + '</span></div>' +
        '<div class="meta">' + (m.caseId?esc(m.caseId)+' · ':'') + 'To: ' + esc(m.to) + '</div>' +
        (m.providerMessageId ? '<div class="meta">Provider message ID: ' + esc(m.providerMessageId) + '</div>' : '') +
        (m.error ? '<div class="meta">' + esc(m.error) + '</div>' : '') +
        '<pre>' + esc(m.body) + '</pre>' +
        (m.deliveryMode === 'resend' && m.providerMessageId ?
          '<button class="primary" data-operator-path="outbox/' + esc(encodeURIComponent(m.emailId)) + '/receipt">Check delivery</button>' : '') +
      '</div>'
    ).join("") || '<div class="sub">No outbound emails yet.</div>';

    document.getElementById("outboxList").innerHTML = draftList+
      (draftList?'<h3>Delivery history</h3>':'')+deliveryList;
    const access=data.approvalAccess || {};
    const pending=[],restricted=[],history=[];
    for(const a of approvals){
      const stale=isStale(a);
      const finance=a.tool==="process_refund_or_cancel";
      const c=data.cases.find(v=>v.caseId===a.caseId);
      const independent=finance && access.actor && (c?.owner===access.actor ||
        c?.history?.some(h=>h.actor===access.actor && /claim/i.test(h.note)));
      const reason=finance ? (!access.finance?"Named finance reviewer required":independent?"Different finance reviewer required":"")
        : access.review?"":"Reviewer required";
      const status=a.outcome || (stale?"Superseded":a.decision?"Decision submitted":reason);
      const group=a.outcome || stale || a.decision ? history : reason ? restricted : pending;
      if(a.sessionId==="critical-email"){
        group.push(emailCard(a,stale,false,access.review===true));
        continue;
      }
      const url='approvals/'+encodeURIComponent(a.sessionId)+'/'+encodeURIComponent(a.interactionId);
      const fields=Object.entries(a.review).filter(([key])=>key!=="caseId" && key!=="caseVersion");
      const button=(decision,label)=>'<button data-operator-path="'+esc(url)+'" data-decision="'+decision+'">'+label+'</button>';
      const retry=a.decision && !a.outcome && !stale && !reason && a.decidedBy===access.actor;
      const actions=status ? '<span class="pill">'+esc(status)+(a.decidedBy?" · "+esc(a.decidedBy):"")+'</span>'+
        (retry?button(a.decision,"Retry same decision after 1 minute"):"") : button("approve","Approve")+" "+button("deny","Deny");
      group.push('<div class="case-item"><div class="case-head"><strong>'+esc(a.caseId)+
        ' (v'+esc(a.caseVersion)+') · '+esc(a.tool.replaceAll('_',' '))+'</strong></div>'+
        '<pre>'+esc(fields.map(([key,value])=>key+': '+value).join('\\n'))+'</pre>'+actions+'</div>');
    }
    $('pendingTotal').textContent=$('approvalCount').textContent=pending.length;
    $('approvalsList').innerHTML=(pending.length?'<h3>Pending your review</h3>'+pending.join(""):'<p class="sub">No approvals pending for you.</p>')+
      (restricted.length?'<h3>Awaiting another reviewer</h3>'+restricted.join(""):"")+
      (history.length?'<h3>Approval history</h3>'+history.join(""):"");
    revision=data.revision;
  } catch (e) { $("live").className="";$("live").textContent="Offline";console.error(e); } finally {refreshing=false;}
}

refresh();
setInterval(refresh, 4000);
</script>
</body>
</html>`;
}
