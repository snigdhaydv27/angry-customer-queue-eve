export const dashboardThreadScript = String.raw`
// Model output and customer messages are untrusted text. Only create elements
// for the presentation features used by the triage summaries.
function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function appendInline(parent, value) {
  const tokens = /(\x60[^\x60\n]+\x60|\*\*[^*\n]+\*\*)/g;
  let offset = 0;
  for (const match of value.matchAll(tokens)) {
    parent.append(value.slice(offset, match.index));
    const bold = match[0].startsWith("**");
    const width = bold ? 2 : 1;
    parent.append(element(bold ? "strong" : "code", "", match[0].slice(width, -width)));
    offset = match.index + match[0].length;
  }
  parent.append(value.slice(offset));
}

function formatReply(container, value) {
  container.replaceChildren();
  let paragraph, list, lastItem, code;
  for (const line of value.replace(/\r\n?/g, "\n").split("\n")) {
    if (/^\s*\x60{3}/.test(line)) {
      paragraph = list = lastItem = null;
      if (code) code = null;
      else { code = element("pre"); container.append(code); }
      continue;
    }
    if (code) { code.append(line + "\n"); continue; }
    if (!line.trim()) { paragraph = list = lastItem = null; continue; }
    const heading = line.match(/^ {0,3}#{1,6}\s+(.+)/);
    if (heading) {
      const title = element("h3");
      appendInline(title, heading[1]);
      container.append(title);
      paragraph = list = lastItem = null;
      continue;
    }
    const bullet = line.match(/^\s*([-*+]|\d+[.)])\s+(.+)/);
    if (bullet) {
      const type = /^\d/.test(bullet[1]) ? "ol" : "ul";
      if (!list || list.localName !== type) {
        list = element(type);
        if (type === "ol") list.start = parseInt(bullet[1], 10);
        container.append(list);
      }
      lastItem = element("li");
      appendInline(lastItem, bullet[2]);
      list.append(lastItem);
      paragraph = null;
      continue;
    }
    if (lastItem && /^\s+/.test(line)) { appendInline(lastItem, " " + line.trim()); continue; }
    list = lastItem = null;
    if (!paragraph) { paragraph = element("p"); container.append(paragraph); }
    else paragraph.append(element("br"));
    appendInline(paragraph,line);
  }
}

function comment(author, avatar, kind) {
  const node = element("div","comment " + kind);
  const body = element("div");
  const byline = element("div","author");
  const time = element("time");
  const now = new Date();
  time.dateTime = now.toISOString();
  time.textContent = now.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});
  byline.append(element("strong","",author), time);
  body.append(byline);
  const icon = element("span","avatar",avatar);
  icon.setAttribute("aria-hidden","true");
  node.append(icon, body);
  return {node, body, byline, time};
}

function startThread(payload) {
  const thread = element("article","thread");
  const name = payload.senderName || "Anonymous Buyer";
  const customer = comment(name, Array.from(name)[0].toUpperCase(),"customer");
  const names = {webchat:"Website chat",instagram:"Instagram",email:"Email",x:"X"};
  customer.byline.insertBefore(element("span","channel",names[payload.channel] || payload.channel),customer.time);
  customer.body.append(element("div","message",payload.text));
  const agent = comment(publicPreview?"Rules demo":"Eve",publicPreview?"QG":"ev","agent");
  const state = element("span","state","In progress");
  state.dataset.state = "pending";
  state.setAttribute("role","status");
  agent.byline.insertBefore(state,agent.time);
  const reply = element("div","reply","Reviewing this complaint…");
  agent.body.append(reply);
  thread.append(customer.node,agent.node);
  const feed = document.getElementById("threads");
  document.getElementById("threadEmpty").hidden = true;
  feed.prepend(thread);
  document.getElementById("threadCount").textContent = feed.childElementCount + (feed.childElementCount === 1 ? " thread" : " threads");
  return {state,reply,time:agent.time};
}

function finishThread(view, data) {
  const states = {
    guidance_ready:["Guidance ready","Safety review requested."],
    assessed:["Assessed","See the case for pending actions."],
    completed:["Completed","Triage completed. Eve returned no reply text."],
    "awaiting-input":["Awaiting input","Eve is waiting for input or approval."],
    cancelled:["Cancelled","Triage was cancelled."],
    failed:["Failed","Triage failed. Check the Eve terminal for details."],
    unconfirmed:["Awaiting result","Eve accepted this complaint. Check the queue for updates."]
  };
  const info = states[data.status] || ["Submitted","Check the queue for updates."];
  view.state.dataset.state = data.status;
  if(data.autoMergeReason) view.merge = "Auto-merged into " + data.caseId + " · " + data.autoMergeReason;
  view.state.textContent = view.merge ? view.merge + " · " + info[0] : info[0];
  view.reply.classList.toggle("error",data.status === "failed");
  const now = new Date();
  view.time.dateTime = now.toISOString();
  view.time.textContent = now.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});
  formatReply(view.reply,[data.message, data.customerReply, data.reply].filter(Boolean).join("\n\n") || info[1]);
}
`;
