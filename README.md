# The Angry Customer Queue

**Team Name** · Error_404<br>
**Team Members** · Aditya Rai and Snigdha Kumar<br>
**College Name** · National Institute Of Technology Patna

**Live Deployed Link** · [https://angry-customer-queue-eve.vercel.app](https://angry-customer-queue-eve.vercel.app)<br>
**Demo Video Explanation Link** [https://drive.google.com/drive/folders/1qB9Ftil31kcMFo495jIw3VmN3pwffVw3?usp=sharing](https://drive.google.com/drive/folders/1qB9Ftil31kcMFo495jIw3VmN3pwffVw3?usp=sharing)<br>

**Problem 22 · Support Control Room · Eve + Gemini**

*Urgency over anger. Risk over arrival time.*

A parent quietly asks whether a sparking geyser is safe to use around her children. An Instagram creator with 12,000 followers is furious about a broken mixer. Forty delivery questions are already waiting. **Which case should a six-person support team in Chennai open first?**

QueueGuard AI puts the geyser first. It gives the parent immediate safety guidance in private chat, alerts field safety and holds the Instagram reply for review. The Support Lead sees email, website chat, Instagram and X in one queue. Open any case to see the conversation, the evidence behind its rank and the next action a person can take.

![Control Room showing a P0 safety complaint, the ranked inbox, Eve’s assessment and case actions](angry-customer-queue/docs/Control-Room-Preview.png)

*Illustrative desktop view with fictional data. Counts and timestamps change with the local store.* [View the mobile layout](angry-customer-queue/docs/Control-Room-Mobile.png)

[Run locally](#run-locally) · [Demo walkthrough](#demo-walkthrough) · [Architecture](#architecture) · [Configuration](#configuration) · [Verification](#verification)

## Public dashboard on Vercel

Open [QueueGuard AI](https://angry-customer-queue-eve.vercel.app/eve/v1/inbound/dashboard) after deploying this revision. The domain root shows Eve’s status page. Leave operator and adapter credentials unset and keep demo mode enabled for a keyless preview. Named team installations retain the access check.

The public preview uses the same intake, risk rules, priority engine and case controls with fictional orders. Each tab replays its own actions on the server. Reloading clears the session. Use fictional details only. The preview supports up to 80 actions and simulates public approval. It does not call Gemini, send mail, execute financial actions or run background sweeps. Use the local setup below to evaluate the full agent.

## Run locally

Use **Node.js 24.12+** and npm. Open PowerShell in the extracted project folder containing `package.json`. Install the locked dependencies once.

```powershell
npm ci
```

**To verify without credentials**, run `npm test`. This runs TypeScript checks and isolated Eve and Store Ops integration tests with a scripted model. It does not assess live Gemini responses or start a persistent dashboard.

**To try your own complaints**, create the local configuration without overwriting an existing file.

```powershell
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

Choose one route in `.env.local`. Keep demo mode enabled and use fictional customer details. The model still receives the submitted content.

| Route | Credential |
| --- | --- |
| Gemini through Vercel AI Gateway | Set `AI_GATEWAY_API_KEY`. This route wins if both keys are present. |
| Direct Gemini | Set `GOOGLE_GENERATIVE_AI_API_KEY` and leave the gateway key unset in both the file and shell. |

`EVE_MODEL_ID` optionally selects a Gemini model available to your project. [Model selection](agent/lib/model.ts) applies to the root agent and subagents. Both routes run **inside Eve**.

```powershell
npm run dev
```

Open the [Support Control Room](http://127.0.0.1:2000/eve/v1/inbound/dashboard). Keep the terminal open. The [development runner](scripts/dev-runner.mjs) starts Eve and Store Ops MCP on ports 2000 and 3100. Stop both with Ctrl+C.

**Judges can open the local dashboard without an operator key.** Leave operator and adapter credentials blank, keep demo mode enabled and allow cookies. Each start creates a fresh demo database. Refresh the page to renew the one-hour session.

## Demo walkthrough

Start with individual cases in **Sample complaints**. Open **Priority queue** after each submission to inspect the stored result. **Conversations** shows the current session’s submissions and model responses. The **Eve assessment** is for operators. Only the separate customer guidance is intended for the buyer.

| Try this | What to inspect |
| --- | --- |
| 1. Submit Divya’s Instagram comment, then Lakshmi’s web chat. | The calm hazard should outrank the public complaint. Open **Team alerts** and use **Acknowledge alert** for the field safety incident. The case stays open for follow-up. |
| 2. Open **Approvals** for Divya. | Review the exact draft and case version. **Approve** or **Deny** resumes the waiting Eve interaction. A changed case invalidates an old proposal. |
| 3. Submit Mohit’s refund request and Sam’s installation charge report. | Compare Mohit’s claim with the processed refund. Look for a discrepancy requiring review and a separate fraud escalation for the alleged cash demand. |
| 4. Submit Arun’s update request, then his cancellation request. | Find one history for order #88213. The latest request should supersede the status enquiry. Financial decisions require an independent, named finance reviewer or admin. |
| 5. Try Sunita’s Hinglish remote question and the law firm’s email. | Look for private troubleshooting guidance for Sunita and a legal hold with no customer reply for the notice. |
| 6. Select **New complaint** and write your own message. | Try “Where is my refund?” and then “How do I check the cancellation policy?” Check whether the assessment distinguishes a question from an instruction to move money. |

**Run morning queue** submits all eight sample messages. The batch may take several minutes because a single complaint can require multiple model calls. The list and case reader scroll independently.

**Managing a case.** Use **Claim**, **Transfer** and **Resolve** to manage ownership. Claiming a case leaves individual alerts unacknowledged. Use **Show resolved** to find a case to reopen.

**Critical email drafts.** Try the Lakshmi preset. A P0 safety case with a private email creates a customer draft under **Email outbox → Awaiting approval**, in the case and in **Approvals**. A legal hold creates an internal follow-up for Legal only. Safety cases without a private email route the follow-up to Field Safety. Choose **Review & edit email** to edit the subject and message, then **Save draft**, **Deny** or **Approve & send**. Saving does not send. Approval sends the reviewed text to the original address and opens **Email outbox**. Demos simulate delivery. Live delivery requires a configured email provider. Legal holds block customer contact. Immediate private chat guidance and internal safety alerts continue independently.

**Automatic merging.** Both complaints must explicitly include the same order ID and private email. A shared thread, handle, follow-up message or order inferred from email alone cannot trigger a merge. When one active case matches and names do not conflict, the second message shows **Auto-merged** with the case ID and reason. The case history labels each automatically grouped message. Grouping alone does not verify ownership.

**Force merge.** Open either case, select **Force merge** and enter the other active case ID or order ID. If several cases match, use the exact case ID. Reviewers must confirm the identities before combining histories. If only one case has a linked order, that case stays open. For conflicting private identities, the other complaint must reference the same order or match the verified buyer’s name. Different order IDs are blocked. The decision log records the merge and prior approvals become stale.

### Test a fictional order and buyer identity

1. Open **Demo orders** in the public preview, local demo or an admin demo session. Save `TEST-42` for Asha Das with `asha@example.com`. Use fictional data only.
2. Choose **Raise complaint for #TEST-42**, enter “My order is late” and submit. Open the case in the queue to see **VERIFIED MATCH**.
3. Repeat with a different email, then with the original email and a different name. Each mismatch stays unlinked. The assessment shows **NOT FOUND** with “Order identity mismatch”. Try an unsaved ID to see “No unique order found”.

The check compares the private email and any supplied name, ignoring case and extra spaces. A public handle alone cannot verify ownership. These are record comparisons, not proof that the sender controls the email account. **Reset store** clears temporary orders, complaints and approvals and restores the sample data. In the public preview this affects only the current tab. In team demos only admins can reset the store.

### Two example conversations

These illustrate expected handling. Live wording can vary.

> **Buyer · web chat** — “The geyser is making a sparking sound and smells burnt. Is it safe to use?”
>
> **Customer guidance** — “Please stop using the appliance and keep everyone away from it. If anyone is in immediate danger, contact local emergency services.”
>
> **Operator view** — P0 safety. Check the field safety alert and its acknowledgement separately from the customer reply.

> **Buyer · email** — “Order #88213 is late. Please update me.”
>
> **Buyer · follow-up with the same email and order ID #88213** — “Forget it. Cancel the order and refund me.”
>
> **Operator view** — Retain both messages, retire the earlier draft and review the new request against the order record. No refund is promised.

## Architecture

[Open the standalone architecture diagram](angry-customer-queue/docs/architecture.svg) if your Markdown viewer does not render Mermaid.

```mermaid
flowchart TD
    A[Control Room or channel adapter] --> B[Eve inbound channel]
    B --> C[Validate event and match case]
    C --> D[(SQLite case history)]
    C --> E[Immediate risk checks]
    E -->|Safety, legal or fraud| F[Specialist alerts]
    E -->|Private chat hazard without legal hold| M[Customer guidance]
    C --> G[Eve agent with Gemini]
    G --> H[Triage scorer and public drafter]
    G --> I[Store Ops MCP]
    I --> J[Order and refund evidence]
    H --> K[Case tools and priority rules]
    J --> K
    E --> K
    K --> D
    K -->|Legal hold| L[Internal review only]
    K -->|Eligible private troubleshooting| M
    K -->|Public reply, email or financial request| N[Human review]
    N --> O[Check reviewer and case version]
    O --> D
    P[Eve schedules] --> F
    D --> P
    D --> Q[Ranked queue and decision history]
```

### Where decisions happen

- **Capture before inference.** The [inbound channel](agent/channels/inbound.ts) and [intake layer](agent/lib/intake.ts) save the event before model work. Reusing the same source event ID protects against delivery retries. A new follow-up needs its own ID.
- **Decide what needs a person.** The [root agent](agent/agent.ts) follows [workflow instructions](agent/instructions.md). The [triage scorer](agent/subagents/triage-scorer/) assesses risk and the [public drafter](agent/subagents/public-drafter/) prepares wording. [Skills](agent/skills/) supply handling guidance. [Tools](agent/tools/) enforce action checks.
- **Check the customer’s account.** [Store Ops MCP](mcp-server/server.mjs) exposes synthetic order and refund evidence. A social handle alone cannot establish private order ownership. If the lookup fails, a person must verify the record. Uncertain links require review.
- **Keep a decision history.** [SQLite storage](agent/lib/store.ts) retains cases and events. [Hooks](agent/hooks/) support auditing. The [dashboard](agent/lib/dashboard-html.ts) reads the queue and presents the operator controls.

### How the queue ranks cases

[Priority rules](agent/lib/priority.ts) assign a tier first and use a higher subscore for greater urgency within a tier. Within P1, suspected staff fraud comes first. When scores tie, unassigned work comes first, followed by older cases. Tone alone cannot push a public complaint above a physical hazard.

| Tier | Signals | Handling |
| --- | --- | --- |
| P0 | Physical danger or a legal notice | Route to the specialist team. A legal hold blocks customer contact even when another risk is present. |
| P1 | Suspected staff fraud, significant public exposure or a complaint awaiting assessment | Investigate privately, review unfinished assessments and approve public wording before release. |
| P2 | Conflicting records, changed intent or routine requests | Preserve history, check evidence and flag discrepancies. |
| P3 | Simple private troubleshooting | Offer guided help and track whether it reached the buyer. |

### Scheduled work

Use the sidebar buttons during development. The [schedule definitions](agent/schedules/) use Asia/Kolkata time.

| Control | Schedule | Purpose |
| --- | --- | --- |
| Check P0 alerts | Every 15 minutes | Check safety, legal and fraud alerts. Escalate unacknowledged incidents to the lead after five minutes and the duty manager after ten. |
| Run SLA sweep | Every 30 minutes | Flag unanswered P1 cases after 30 minutes and P2/P3 cases after two hours, including assigned work. Flag three or more cases with the same product category and symptom in 24 hours. |
| Run EOD digest | Daily at 19:00 IST | Summarize the queue and product issues for the team. |

A scheduled check can flag a missed response even after someone has claimed the case. The team still needs to acknowledge the incident and follow up with the buyer.

**Deploy from GitHub.** In Vercel, select the repository and set Root Directory to angry-customer-queue. Use the standard npm run build command. Eve generates the schedules directly. The same intervals apply locally and on Vercel. A follow-up runs on the next scheduled check, so it may go directly to the duty manager if ten minutes have already passed. Initial risk detection still runs on intake. See [hosting requirements](#connecting-an-adapter) before sharing a public link.

## Configuration

[.env.example](.env.example) lists the available settings. Keep secrets in `.env.local`. Restart the development runner after changes. Keep the development server on a trusted local machine. For named access, enter your assigned key under **Approvals** and choose **Load approvals**.

| Optional feature | Environment variables |
| --- | --- |
| Demo and storage | `SUPPORT_DEMO_MODE`, `SUPPORT_DATA_DIR`. Live mode starts with an empty database. |
| Model pacing and fallback | `SUPPORT_MODEL_RPM`, `SUPPORT_MODEL_FAILOVER`. Enable fallback only if both providers may receive complaint content. |
| Store Ops MCP | `STORE_OPS_MCP_URL`, `STORE_OPS_KEY`. The development runner generates a shared key for both services. |
| Legacy single operator | `SUPPORT_OPERATOR_KEY`, `SUPPORT_OPERATOR_NAME`. This account cannot approve actions or administer the store. |
| Team access | `SUPPORT_OPERATOR_KEYS` and `SUPPORT_OPERATOR_ROLES` map names to credentials and roles. Roles include agent, reviewer, finance and admin. |
| Backend adapters | `SUPPORT_ADAPTER_KEY`, `SUPPORT_TRUST_ADAPTER_METRICS`, `SUPPORT_RECORDS_KEY`, `SUPPORT_DISPATCH_KEY`. See [adapter setup](docs/adapters.md). |
| Instagram reach | `META_INSTAGRAM_ACCOUNT_ID`, `META_INSTAGRAM_ACCESS_TOKEN`, `META_GRAPH_VERSION`. Divya’s sample uses fictional reach. Manually entered follower counts are ignored. |
| Email alerts | `EMAIL_FROM`, `ALERT_TO_EMAIL` and either `RESEND_API_KEY` or `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`. See the example file for team overrides. |
| Slack alerts | `SLACK_WEBHOOK_URL` and the specialist webhook names in the example file. |

**Demo boundaries.** The ERP, social posts, refunds and cancellations are simulated. The four channel endpoints accept events from the dashboard or an adapter. They do not automatically collect messages from real accounts. Attachments are represented by filenames. Demo delivery keeps outbound alerts local. Gemini calls still use provider quota.

### Connecting an adapter

POST JSON to `/eve/v1/inbound/{email,webchat,instagram,x}` using the appropriate channel path. Send the configured credential in `x-support-operator`. Include `text` and a stable `sourceEventId`. Supply `threadId` and ISO `occurredAt` when available. Use a new ID for each follow-up. Show only `customerReply` to the buyer. A web chat adapter confirms presentation via POST to `/eve/v1/inbound/replies/{eventKey}/delivered`.

For delayed web chat guidance, poll `GET /eve/v1/inbound/replies/{eventKey}`. The [adapter guide](docs/adapters.md) also covers authenticated order snapshots and approved handoffs. A finance handoff refers a case for independent review. It does not transfer money.

**Hosting.** The local runner starts two services and stores cases and request budgets in SQLite. A public deployment needs persistent shared storage, a reachable MCP service, scheduled execution and an access policy. The keyless demo session is restricted to loopback.

## Verification

| Command | What it checks |
| --- | --- |
| `npm test` | TypeScript and isolated integration checks, including replay, safety priority, ERP conflicts, stale approvals and acknowledgement escalation. |
| `npm run build` | Compiles the Eve application. |
| `npm run test:gemini` | Runs fictional remote-control and cancellation-policy questions with the configured model and checks the immediate local response to an oven hazard. Consumes quota. |
| `npm run eval` | Evaluates model judgment on additional scenarios. Run with operator credentials, Store Ops and isolated demo data. |

### Troubleshooting

- **The dashboard asks for a key.** For the keyless demo, start both services with `npm run dev`, leave operator and adapter credentials blank and open the direct 127.0.0.1 dashboard link. In team mode, use your assigned key.
- **Force merge cannot find an order.** Search for the other active case, such as `CASE-1002`. An order that exists only in purchase records has no complaint history to merge.
- **The complaint was accepted but no answer appeared.** Inspect the saved case and **Conversations**. Acceptance confirms intake. If model work failed, assign the case for human review.
- **The provider returned 429.** One complaint may trigger several model steps or retries. Check the active provider and model. [Request pacing](agent/lib/request-budget.ts) can slow local calls but cannot increase provider quotas.
- **The dashboard is unavailable.** Check both startup messages and the URL printed by the runner. Direct Gemini does not replace a stopped Eve server.
- **An approval disappeared.** Check the case history for a newer message, legal hold or resolved state before requesting another draft.
