// Sidebar, inset header and metric grid adapted from https://21st.dev/@shadcnstore/components/app-1
export const dashboardStyles = `
:root{--ink:#1c2034;--muted:#656c81;--line:#e3e6ef;--soft:#f6f7fb;--accent:#6744df;--tint:#f1eeff}
*{box-sizing:border-box;scrollbar-width:thin;scrollbar-color:#ccd0dc transparent}
[hidden],#shade{display:none!important}
body{margin:0;height:100vh;height:100dvh;display:flex;overflow:hidden;color:var(--ink);background:var(--soft);font:14px/1.5 "Segoe UI",Arial,sans-serif}
h1,h2,h3,p{margin:0}
h1{font-size:26px;letter-spacing:-.8px;margin-right:auto}
h2{font-size:17px;letter-spacing:-.35px}
h3{font-size:14px}
button,input,textarea,select{font:inherit;color:inherit;border:1px solid #dfe1ea;border-radius:9px;background:white;padding:9px 12px;min-width:0}
button,.title,header,footer,.author,.case-head,.section-title,.logo,.filters,.tags,.case-tools{display:flex;align-items:center;gap:10px}
button{cursor:pointer;font-size:13px;font-weight:600;justify-content:center;transition:background .15s}
button:hover{background:#f3f3fa}
button:disabled{cursor:wait;opacity:.55}
:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
svg{flex:none}
.primary,.submit,[data-decision=approve]{color:white;background:var(--accent);border-color:transparent;box-shadow:0 2px 4px #49399922}
[data-decision=deny]{background:#c62828;color:white;border-color:transparent}
[data-decision=deny]:hover{background:#991b1b}
.primary:hover,.submit:hover,[data-decision=approve]:hover{background:#5331c9}
#rail,main,.page,#casesPanel,.list,nav,#conversation{display:flex;flex-direction:column;min-height:0;min-width:0}
#rail{width:223px;flex:none;padding:0 14px;background:white;border-right:1px solid var(--line)}
.logo{height:77px;padding-left:10px;font-size:18px;letter-spacing:-.6px;flex:none}
nav{overflow:auto;gap:3px;flex:1}
nav small{font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:1.25px;color:#737990;margin:23px 12px 8px}
#rail button,header button{border:0;color:#525a70;justify-content:flex-start;font-weight:500;padding:11px}
#rail button[aria-current=page]{background:var(--tint);color:#5735cd;font-weight:650}
nav i,h3 span,.counter{margin-left:auto;font:600 11px "Segoe UI",sans-serif;background:var(--soft);border-radius:6px;padding:3px 7px}
[aria-current=page] i{background:white}
footer{border-top:1px solid var(--line);margin-top:10px;padding:18px 9px}
main,.page,#casesPanel,.list,#conversationScroll,#queueList,.view.card,.desk{flex:1;min-height:0;min-width:0}
.crumb{font-size:12px;line-height:1.45}
.crumb strong{color:#252942;font-size:14px}
.crumb strong span,header #crumb{display:none}
@media(max-width:950px){.crumb strong span{display:inline}}
@media(max-width:740px){header #crumb{display:block}header #crumb::before{content:"QueueGuard AI";display:block;font-size:11px;color:#5735cd}}
@media(max-height:600px){.crumb>div{display:none}}
header{background:white;border-bottom:1px solid var(--line);padding:0 24px;height:62px;flex:none;font-size:13px}
.crumb,.sub,.meta,time,.channel,.empty,.snippet,.tags{color:var(--muted)}
#live{margin-left:auto;display:flex;align-items:center;gap:7px;font-size:12px}
#live:before{content:"";width:7px;height:7px;border-radius:100%;background:#db8d32;box-shadow:0 0 0 4px #ffefda}
#live.online:before{background:#13ad77;box-shadow:0 0 0 4px #def8ec}
.page{padding:23px 28px 26px;gap:20px}
#casesPanel{gap:18px}
#stats,.desk,.row,.preset-grid{display:grid;gap:16px}
#stats{grid-template-columns:repeat(4,1fr)}
#stats button,.card{border:1px solid var(--line);border-radius:15px;background:white;box-shadow:0 2px 4px #22265404;overflow-wrap:anywhere;min-width:0}
#stats button{padding:16px 20px;justify-content:flex-start;text-align:left;gap:14px;color:var(--muted);font-weight:500}
#stats button:hover{border-color:#aa99ea}
#stats svg{height:42px;width:42px;border-radius:12px;padding:10px;background:var(--tint);color:var(--accent)}
#stats button:nth-child(2) svg{background:#ffebee;color:#db385a}
#stats button:nth-child(3) svg{background:#fff3da;color:#c17b14}
#stats button:last-child svg{background:#dcf8f0;color:#078460}
#stats b{display:block;font-size:25px;color:var(--ink);line-height:1.25}
.desk{grid-template-columns:minmax(310px,36%) minmax(0,1fr)}
.list{overflow:hidden}
.list>.case-head,.person{padding:18px 20px}
.case-head,.section-title{justify-content:space-between}
#archive{border:0;color:var(--accent);padding:4px;font-size:12px}
.filters{padding:0 16px 16px}
.filters label{flex:1;position:relative;min-width:0}
.filters svg{position:absolute;top:10px;left:10px;color:var(--muted)}
.filters input{width:100%;padding-left:34px;background:var(--soft)}
.filters input,.filters select{font-size:13px;padding-block:8px}
#queueList,#reader,.view.card,#conversationScroll,#spikesBox{overflow:auto;overscroll-behavior:contain}
.ticket{padding:17px 18px;border:none;border-top:1px solid var(--line);border-radius:0;width:100%;align-items:flex-start;text-align:left;font-weight:400}
.ticket[aria-pressed=true]{background:#f5f3ff;box-shadow:inset 3px 0 var(--accent)}
.ticket>div{min-width:0;flex:1}
.ticket b{font-size:14px}
.snippet,.ticket b{white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.snippet{margin:4px 0 9px}
.tags,time{font-size:11px;flex-wrap:wrap}
time{white-space:nowrap}
.person{justify-content:flex-start;border-bottom:1px solid var(--line);position:sticky;top:0;background:white}
.person .badge{margin-left:auto}
.reader-body,.view.card,.compose{padding:21px 24px}
.meta,.sub{font-size:12.5px;line-height:1.65}
.meta svg,.assessment svg{vertical-align:middle;margin-right:6px}
.reader-body article{margin:16px 0}
.reader-body .message{background:var(--soft);border-radius:3px 12px 12px 12px;padding:12px 15px;margin-top:6px;width:fit-content}
.assessment{padding:16px 18px;background:#f7f5ff;border:1px solid #e5dfff;border-radius:13px;margin:20px 0;line-height:1.65}
.assessment>b{color:#5d3dd2}
#summary,.assessment p,details,.sub{margin:9px 0}
.assessment .pill{background:#ebe6ff;color:#564197}
summary{cursor:pointer;font-weight:600;font-size:13px}
.case-tools,.author,.case-head,.tags{flex-wrap:wrap}
.ticket .case-head{flex-wrap:nowrap}
.case-tools{margin-top:16px}
.case-tools button{
  text-transform:capitalize;color:white;background:var(--action-color,#6040d5);
  border-color:transparent;box-shadow:0 2px 4px #20234c24;transition:filter .15s;
}
.case-tools [data-case-action="transfer"]{--action-color:#2958b9}
.case-tools [data-case-action="resolve"]{--action-color:#994507}
.case-tools [data-case-action="force merge"]{--action-color:#9a3412}
.case-tools button:hover{filter:brightness(.88)}
.case-tools button:active{filter:brightness(.76)}
.case-tools button:focus-visible{outline:2px solid #202344;outline-offset:3px}
.empty{text-align:center;padding:50px 12px}
  .thread { padding:20px 0 4px; overflow-wrap:anywhere; }
  .thread + .thread { border-top:1px solid var(--line); margin-top:18px; }
  .comment { display:grid; grid-template-columns:34px minmax(0,1fr); gap:11px; position:relative; }
  .comment.customer { padding-bottom:15px; }
  .customer::after { position:absolute; content:""; top:38px; bottom:3px; left:16px; border-left:2px solid #d9e4df; }
  .avatar { display:grid; place-items:center; width:34px; height:34px; border-radius:50%; font-size:13px; font-weight:750; color:#38467a; background:#e6e9fa; }
  .agent .avatar { border-radius:10px; color:#fff; background:var(--accent); font-size:12px; }
  .author { min-height:30px; gap:7px; }
  .author time { margin-left:auto; font-size:12px; }
  .message { white-space:pre-wrap; }
  .reply { margin-top:4px; max-width:78ch; background:#f1f8f4; border:1px solid #d3e6da; padding:13px 17px; border-radius:2px 12px 12px 12px; line-height:1.65; }
  .reply.error { background:#fff4f0; border-color:#e9c8ba; }
  .state,.badge,.pill { display:inline-block; font-size:11px; font-weight:650; padding:2px 8px; border-radius:12px; background:#e9efec; color:#3f5651; }
  .state[data-state="completed"],.P3_SIMPLE_FIX { background:#dcf4e4; color:#195a39; }
  .state[data-state="failed"],.P0_SAFETY { background:#ffe3dd; color:#942d24; }
  .state[data-state="pending"],.P2_CONFLICT,.P2_STANDARD { background:#fff1d1; color:#75510a; }
  .P0_LEGAL { background:#ede7fc; color:#5d3690; }
  .P1_FRAUD,.P1_PR_VIRAL { background:#ffead9; color:#894411; }
  .reply p + p,.reply ul,.reply ol { margin:9px 0; }
  .reply li + li { margin-top:5px; }
  .reply ul,.reply ol { padding-left:23px; }
  .reply h3 { font-size:16px; margin:15px 0 6px; }
  .reply > :first-child { margin-top:0; }
  .reply > :last-child { margin-bottom:0; }
  .reply code { font: .89em/1.55 Consolas,monospace; background:#dfece5; padding:1px 4px; border-radius:4px; }
  .reply pre { padding:10px; background:#e2ede7; border-radius:7px; font-family:Consolas,monospace; }

.avatar{flex:none;color:#583abe;background:#e7e1ff}
.ticket:nth-child(3n+2) .avatar{background:#d5f3f3;color:#11676d}
.ticket:nth-child(3n) .avatar{background:#fee5da;color:#a94828}
.person .avatar{height:40px;width:40px}
#threads{max-width:850px;margin:auto}
.case-item{margin-top:16px;padding:18px;border-radius:12px;border:1px solid var(--line)}
pre{white-space:pre-wrap;font:inherit}
.case-item button{display:inline-flex;margin:8px 6px 0 0}
#spikesBox:empty,#successToast:empty{display:none}
#spikesBox{max-height:12vh;background:#fff2d5;color:#8d4600;padding:8px 16px;border-radius:9px}
#statusBar,#successToast{position:fixed;bottom:16px;left:50%;transform:translateX(-50%);background:var(--ink);color:white;padding:12px 18px;border-radius:12px;z-index:8;pointer-events:none;max-width:90vw}
#successToast{background:#126149}
dialog{width:min(540px,95vw);border:0;border-radius:18px;padding:0;color:inherit}
#emailDialog{width:min(640px,95vw)}
#emailForm{padding:24px;max-height:85vh;overflow:auto;overflow-wrap:anywhere}
#emailForm textarea{line-height:1.5;min-height:180px}
.email-actions{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
#mergeForm{padding:24px;display:grid;gap:12px;font-size:14px;overflow-wrap:anywhere;grid-template-columns:minmax(0,1fr)}
#mergeForm label{font-weight:600}
#mergeForm p:empty{display:none}
.merge-actions{display:flex;gap:10px;justify-content:flex-end}
#mergeSubmit:disabled{opacity:.5;cursor:not-allowed}
dialog::backdrop{background:#15153266;backdrop-filter:blur(3px)}
.close{position:absolute;right:14px;top:10px;font-size:22px;border:none;padding:3px 10px}
.row,.preset-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.scroll-area label,#approvalsPanel label{display:block;font-size:13px;font-weight:600;margin:12px 0 4px}
.scroll-area :is(input,textarea,select),.submit{width:100%}
textarea{resize:vertical;min-height:90px}
.submit,.preset-grid,#approvalsPanel button{margin-top:14px}
.preset-btn{padding:18px;justify-content:flex-start}
.form-error{color:#ac2424}
@media(max-width:1100px){.page{padding:16px}#stats button{padding:12px;gap:8px}}
#date{margin-left:auto;color:var(--muted);font-size:12px}
#live{margin-left:10px}
#shownCount{margin-right:auto}
#stats button[aria-pressed=true]{border-color:#c5b9f8}
@media(min-width:951px){
.toggle #rail{width:74px}
.toggle #rail :is(.logo b,footer div,nav i,nav small){display:none}
.toggle #rail button{font-size:0;gap:0;justify-content:center}
.toggle #rail :is(.logo,footer){justify-content:center;padding-inline:0}
.toggle #rail button:nth-of-type(6),.toggle #rail button:nth-of-type(8){margin-top:22px}
}
@media(max-width:950px){
#date{display:none}
#live{margin-left:auto}
#rail{display:none}
.toggle #rail{display:flex!important;position:fixed;inset:0 auto 0 0;z-index:6}
.toggle #shade{display:block!important;position:fixed;inset:0;background:#17203966;border:none;z-index:5}
}
@media(max-width:740px){
header{height:46px;padding:0 8px}.crumb{display:none}
.page,#casesPanel,.desk,#stats{gap:9px}.page{padding:10px}
.title{flex-wrap:wrap;gap:5px}.title button{padding:7px;font-size:12px}
h1{display:none}.title{justify-content:space-between}
#stats{grid-template-columns:repeat(4,minmax(0,1fr))}
#stats button{padding:6px;font-size:10px;text-align:center;justify-content:center;line-height:1.2}
#stats svg{display:none}#stats b{font-size:18px}
.desk{grid-template-columns:1fr;grid-template-rows:40% minmax(0,1fr)}
.filters,.list>.case-head,.person,.ticket,.reader-body,.view.card,.compose{padding:9px 12px}
.filters{padding-top:0}.preset-grid{grid-template-columns:1fr}
.person{position:static}.person .badge{margin-left:0}
#statusBar,#successToast{width:90vw}
}
@media(max-height:600px){#stats{display:none}.list>.case-head{padding:2px 10px}.desk{grid-template-rows:1fr;grid-template-columns:45% minmax(0,1fr)}.filters{flex-wrap:wrap}.filters label{min-width:90px}.page{padding:5px;gap:5px}header{height:38px}.filters{padding:4px}}
`;
