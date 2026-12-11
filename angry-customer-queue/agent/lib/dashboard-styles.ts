export const dashboardStyles = `
  :root { color-scheme:light; --ink:#162e38; --muted:#526975; --line:#d5e0dd; --soft:#f0f5f3; --teal:#006b58; }
  * { box-sizing:border-box; }
  body { margin:0; min-height:100vh; min-height:100dvh; display:flex; flex-direction:column; color:var(--ink); background:#f1f4f1; font:15px/1.55 "Inter","Segoe UI",sans-serif; }
  h1,h2,h3,p { margin:0; }
  header { background:#122f35; color:white; border-bottom:4px solid #8bd6ab; }
  .toolbar,.grid { max-width:1640px; margin:auto; padding:20px clamp(16px,3vw,52px); }
  .toolbar,.brand,.actions,.case-head,.author,.section-title { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
  .toolbar,.case-head,.section-title { justify-content:space-between; }
  .brand { gap:13px; flex-wrap:nowrap; }
  .mark { display:grid; place-content:center; gap:3px; width:42px; height:42px; border-radius:11px; background:#a5e7ba; transform:rotate(-4deg); }
  .mark i { width:21px; height:4px; border-radius:4px; background:#123d35; }
  .mark i:nth-child(2) { width:15px; }
  .mark i:last-child { width:9px; }
  h1 { font-size:clamp(18px,2vw,24px); letter-spacing:-.04em; line-height:1.2; }
  .brand small { color:#c4d7d4; font-size:12px; }
  button,select,input,textarea { font:inherit; }
  button { cursor:pointer; border:1px solid transparent; font-size:13px; font-weight:650; line-height:1.35; border-radius:9px; padding:10px 13px; color:white; background:var(--teal); }
  button:hover { filter:brightness(.94); }
  button:disabled { opacity:.65; cursor:wait; }
  :focus-visible { outline:3px solid #2a9486; outline-offset:3px; }
  .actions { gap:7px; }
  .actions button { background:#204047; color:#f3f8f6; border-color:#486166; }
  .actions button:first-child { background:#a5e7ba; border-color:#a5e7ba; color:#10392e; }
  .actions .danger { background:transparent; color:#ffd2c9; }
  .grid { flex:none; width:100%; display:grid; grid-template-columns:minmax(320px,.95fr) minmax(0,1.8fr); grid-template-rows:auto auto; gap:14px; padding-block:14px; }
  .card { min-width:0; background:#fff; border:1px solid var(--line); border-radius:16px; padding:clamp(17px,2vw,26px); box-shadow:0 3px 12px #16372a05; }
  .compose { grid-column:1; grid-row:1; }
  .inbox { grid-column:2; grid-row:1 / span 2; min-width:0; min-height:auto; display:grid; grid-template-rows:minmax(360px,auto) minmax(320px,auto); gap:14px; }
  .extras { grid-column:1; grid-row:2; display:flex; flex-direction:column; gap:14px; min-width:0; }
  #orders { padding-block:12px; }
  .compose,#conversation,#samples,.operations,.ops-panel:not([hidden]) { display:flex; flex-direction:column; min-height:auto; }
  .scroll-area { min-height:auto; overflow:visible; padding:3px; }
  .scroll-area:focus-visible { outline-offset:-3px; }
  .card h2,.section-title,.ops-nav,.compose > .submit { flex:none; }
  .section-picker { display:none; }
  h2,.extra-title { font-weight:720; font-size:20px; letter-spacing:-.035em; }
  .sub,.meta,.author time,.channel { color:var(--muted); font-size:13px; }
  .sub { margin-top:4px; }
  label { display:block; color:#344c53; font-size:12px; font-weight:650; margin:13px 0 5px; }
  input,select,textarea { width:100%; background:#fcfdfc; border:1px solid #b9c9c4; color:var(--ink); border-radius:8px; padding:9px; font-size:14px; }
  textarea { min-height:100px; resize:vertical; display:block; }
  .row,.preset-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:0 10px; }
  .submit { width:100%; margin-top:14px; }
  .preset-grid { gap:7px; margin-top:14px; }
  .preset-btn { color:#294e46; background:var(--soft); text-align:left; font-weight:570; }
  summary { cursor:pointer; }
  .section-title { padding-bottom:15px; border-bottom:1px solid var(--line); }
  .counter { font-size:12px; font-weight:650; color:var(--muted); font-variant-numeric:tabular-nums; }
  .empty { padding:24px 12px; text-align:center; color:var(--muted); background:#f7faf8; border:1px dashed #c7d7d1; border-radius:11px; margin-top:16px; }
  .empty strong { display:block; color:#2d4942; font-size:16px; }
  .empty p { margin-top:3px; font-size:14px; }
  .thread { padding:20px 0 4px; overflow-wrap:anywhere; }
  .thread + .thread { border-top:1px solid var(--line); margin-top:18px; }
  .comment { display:grid; grid-template-columns:34px minmax(0,1fr); gap:11px; position:relative; }
  .comment.customer { padding-bottom:15px; }
  .customer::after { position:absolute; content:""; top:38px; bottom:3px; left:16px; border-left:2px solid #d9e4df; }
  .avatar { display:grid; place-items:center; width:34px; height:34px; border-radius:50%; font-size:13px; font-weight:750; color:#38467a; background:#e6e9fa; }
  .agent .avatar { border-radius:10px; color:#fff; background:var(--teal); font-size:12px; }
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
  .operations { padding:0; overflow:hidden; }
  .ops-nav { display:flex; gap:4px; flex-wrap:wrap; padding:12px; background:#f8faf9; border-bottom:1px solid var(--line); }
  .ops-nav button { color:var(--muted); background:transparent; }
  .ops-nav button[aria-pressed=true] { color:#164e40; background:#dfefe5; }
  .ops-panel { padding:18px; min-width:0; }
  .queue-list,.record-list { overflow-y:auto; overscroll-behavior:contain; scrollbar-gutter:stable; }
  .case-item { border:1px solid var(--line); border-radius:11px; padding:14px; margin-top:10px; overflow-wrap:anywhere; }
  .meta { margin-top:3px; }
  .msg-box { border-left:3px solid #8fc6ab; padding:6px 10px; margin-top:10px; background:#f6f9f7; }
  .trace,pre { font-size:13px; line-height:1.55; color:#3e555a; }
  .trace { margin-top:10px; }
  .pill { margin:4px 4px 0 0; }
  pre { white-space:pre-wrap; overflow-wrap:anywhere; font-family:inherit; margin:5px 0 0; }
  .status-bar { padding:10px 14px; background:#e4f0eb; color:#224f40; border-radius:9px; margin-bottom:12px; }
  #statusBar { margin:4px auto 0; width:min(96%,1400px); }
  .form-error { margin-top:8px; color:#942d24; font-size:13px; }
  .success-toast {
    position:fixed; z-index:10; bottom:max(20px,env(safe-area-inset-bottom)); right:20px;
    display:flex; align-items:center; gap:10px; max-width:calc(100% - 40px);
    padding:12px 16px; color:#fff; background:#145a42; border-radius:10px;
    box-shadow:0 6px 20px #16372a35; font-size:14px; font-weight:650;
    overflow-wrap:anywhere; pointer-events:none;
  }
  .success-toast:empty { padding:0; box-shadow:none; }
  .success-toast:not(:empty)::before { content:""; width:7px; height:12px; flex-shrink:0; border:solid currentColor; border-width:0 2px 2px 0; transform:rotate(45deg); }
  .spike { color:#753b0a; background:#fff0db; }
  @media (max-width:960px), (max-height:540px) {
    .section-picker { display:flex; align-items:center; gap:12px; padding:8px clamp(16px,3vw,52px) 0; }
    .section-picker label { margin:0; }
    .section-picker select { width:auto; min-width:0; }
    .grid { grid-template: auto / minmax(0,1fr); }
    .inbox,.extras { display:contents; }
    .grid .card { grid-area:1/1; }
    .grid:not([data-section="compose"]) #compose,
    .grid:not([data-section="conversation"]) #conversation,
    .grid:not([data-section="operations"]) #operations,
    .grid:not([data-section="samples"]) #samples,
    .grid:not([data-section="orders"]) #orders { display:none; }
    #orders[open] { display:flex; flex-direction:column; }
    #orders[open]::details-content { display:flex; flex-direction:column; }
    .toolbar { gap:14px; }
    .actions button { font-size:12px; padding:8px 10px; }
  }
  @media (max-width:440px) {
    .card { padding:15px; }
    .operations { padding:0; }
    .comment { grid-template-columns:28px minmax(0,1fr); gap:7px; }
    .avatar { width:28px; height:28px; }
    .customer::after { left:13px; top:32px; }
    .reply { padding:10px 12px; }
  }
`;
