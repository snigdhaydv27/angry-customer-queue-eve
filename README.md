# The Angry Customer Queue
**Problem 22 · Nandini’s Control Room · Eve + Gemini**

A parent quietly asks whether a sparking geyser is safe. An Instagram creator with 12,000 followers is furious about a broken mixer. **Which case should Nandini’s six-person support team in Chennai open first?**

The Control Room puts the geyser first, routes the hazard to field safety and keeps the public reply pending for review. Email, website chat, Instagram and X share one queue. Each case shows the conversation, the evidence behind its rank and the next action a person can take.

![Control Room showing a P0 safety complaint, the ranked inbox, Eve’s assessment and case actions](angry-customer-queue/docs/Control-Room-Preview.png)

*Illustrative desktop view with fictional data. Counts and timestamps change with the local store.* [View the mobile layout](angry-customer-queue\docs\Control-Room-Mobile.png)

[Run locally](#run-locally) · [Demo walkthrough](#demo-walkthrough) · [Architecture](#architecture) · [Configuration](#configuration) · [Verification](#verification)

## Run locally

Use Node.js 24.12+ or 26 and npm. Open PowerShell in the extracted folder containing `package.json`. Install the locked dependencies once.

```powershell
npm ci
```

**To verify without credentials**, run `npm test`. This runs TypeScript checks and isolated Eve and Store Ops integration tests with a scripted model. It does not assess live Gemini responses or start a persistent dashboard.

**To try your own complaints**, create the local configuration without overwriting an existing file.

```powershell
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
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

Open [Nandini’s Control Room](http://localhost:2000/eve/v1/inbound/dashboard). Keep the terminal open. The [development runner](scripts/dev-runner.mjs) starts Eve and Store Ops MCP on ports 2000 and 3100. Stop both with Ctrl+C.

## Demo walkthrough

Start with individual cases in **Sample complaints**. Open **Priority queue** after each submission to inspect the stored result. **Conversations** shows the current session’s submissions and model responses. The **Eve assessment** is for operators. Only the separate customer guidance is intended for the buyer.

| Try this | What to inspect |
| --- | --- |
| 1. Submit Divya’s Instagram comment, then Lakshmi’s web chat. | The calm hazard should outrank the public complaint. Open **Team alerts** and use **Acknowledge alert** for the field safety incident. Acknowledging an alert records ownership and leaves the case open. |
| 2. Open **Approvals** for Divya. | Review the exact draft and case version. **Approve** or **Deny** resumes the waiting Eve interaction. A changed case invalidates an old proposal. |
| 3. Submit Mohit’s refund request and Sam’s installation charge report. | Compare Mohit’s claim with the processed refund. Look for a discrepancy requiring review and a separate fraud escalation for the alleged cash demand. |
| 4. Submit Arun’s update request, then his cancellation request. | Find one history for order #88213. The latest request should supersede the status enquiry. Cancellation still requires human approval. |
| 5. Try Sunita’s Hinglish remote question and the law firm’s email. | Look for private troubleshooting guidance for Sunita and a legal hold with no customer reply for the notice. |
| 6. Choose **ERP test orders**, create a fictional purchase, then select **New complaint**. | Use the same private email and order number in an original complaint. Inspect the record match. Repeat with a different identity to test uncertainty. |

Use **Claim**, **Transfer** and **Resolve** to manage ownership. Use **Merge** only after privately verifying identity. Open **Show resolved** to reopen a case. The list and case reader scroll independently.

**Run morning queue** submits all eight sample messages and may take several minutes. One complaint can require multiple model calls. **Reset store** replaces the local cases, orders and approvals with the initial demo records.

### Two example conversations

These illustrate expected handling. Live wording can vary.

> **Buyer · web chat** — “The geyser is making a sparking sound and smells burnt. Is it safe to use?”
>
> **Customer guidance** — “Please stop using it and keep everyone away from it. If anyone is in immediate danger, contact local emergency services.”
>
> **Operator view** — P0 safety. Check the field safety alert and its acknowledgement separately from the customer reply.

> **Buyer · email** — “Order #88213 is late. Please update me.”
>
> **Buyer · follow-up** — “Forget it. Cancel the order and refund me.”
>
> **Operator view** — Retain both messages, retire the earlier draft and review the new request against the order record. No refund is promised.

## Architecture

```mermaid
flowchart TD
    A[Control Room or channel adapter] --> B[Eve inbound channel]
    B --> C[Validate event and persist intake]
    C --> D[(Local SQLite store)]
    C --> E[Immediate risk checks]
    E -->|Urgent signal| F[Specialist alerts]
    C --> G[Eve agent with Gemini]
    G --> H[Triage scorer and public drafter]
    G --> I[Store Ops MCP]
    I --> J[Fictional order and refund records]
    G --> K[Case tools and priority rules]
    K --> D
    K -->|Legal hold| L[Internal legal review only]
    K -->|Eligible private case| M[Customer guidance]
    K -->|Public or financial action| N[Human review]
    N --> O[Check current version and record decision]
    O --> D
    P[Eve schedules] --> D
    P --> F
    D --> Q[Ranked queue and decision history]
```

### Where decisions happen

- **Capture before inference.** The [inbound channel](agent/channels/inbound.ts) and [intake layer](agent/lib/intake.ts) save the event before model work. Reusing the same source event ID protects against delivery retries. A new follow-up needs its own ID.
- **Separate judgment from enforcement.** The [root agent](agent/agent.ts) follows [workflow instructions](agent/instructions.md). The [triage scorer](agent/subagents/triage-scorer/) assesses risk and the [public drafter](agent/subagents/public-drafter/) prepares wording. [Skills](agent/skills/) supply handling guidance. [Tools](agent/tools/) enforce action checks.
- **Check the customer’s account.** [Store Ops MCP](mcp-server/server.mjs) exposes synthetic order and refund evidence. A social handle alone cannot establish private order ownership. Uncertain links require review.
- **Keep a decision history.** [SQLite storage](agent/lib/store.ts) retains cases and events. [Hooks](agent/hooks/) support auditing. The [dashboard](agent/lib/dashboard-html.ts) reads the queue and presents the operator controls.

### How the queue ranks cases

[Priority rules](agent/lib/priority.ts) assign a tier first and use a higher subscore for greater urgency within a tier. A loud tone alone cannot promote a case above a physical hazard.

| Tier | Signals | Handling |
| --- | --- | --- |
| P0 | Physical danger or a legal notice | Route to the specialist team. A legal hold blocks customer contact even when another risk is present. |
| P1 | Suspected staff fraud or significant public exposure | Investigate privately. Review public wording before release. |
| P2 | Conflicting records, changed intent or routine requests | Preserve history, check evidence and flag discrepancies. |
| P3 | Simple private troubleshooting | Offer guided help and track whether it reached the buyer. |

### Scheduled work

Use the sidebar buttons during development. The [schedule definitions](agent/schedules/) use Asia/Kolkata time.

| Control | Schedule | Purpose |
| --- | --- | --- |
| Check P0 alerts | Every minute | Escalate a P0 incident once if still unacknowledged after five minutes. |
| Run SLA sweep | Every 15 minutes | Surface waiting cases and recurring defect patterns. |
| Run EOD digest | Daily at 19:00 IST | Summarize the queue and product issues for the team. |

For automatic schedules, run `npm run build`, then start `npm run mcp` and `npm start` in separate terminals with the same environment and working directory.

## Configuration

[.env.example](.env.example) lists the available settings. Keep secrets in `.env.local`. Restart the development runner after changes. Localhost review works without an operator key by default. Use a trusted machine.

| Optional feature | Environment variables |
| --- | --- |
| Demo delivery, model pacing and MCP endpoint | `SUPPORT_DEMO_MODE`, `SUPPORT_MODEL_RPM`, `STORE_OPS_MCP_URL` |
| Single operator | `SUPPORT_OPERATOR_KEY`, `SUPPORT_OPERATOR_NAME`. Enter the key under **Approvals** and choose **Load approvals**. |
| Team access | `SUPPORT_OPERATOR_KEYS` and `SUPPORT_OPERATOR_ROLES` map names to credentials and roles. Roles include agent, reviewer, finance and admin. `SUPPORT_ADAPTER_KEY` is for ingestion. |
| Instagram reach | `META_INSTAGRAM_ACCOUNT_ID`, `META_INSTAGRAM_ACCESS_TOKEN`, `META_GRAPH_VERSION`. Treat demo follower counts as unverified. |
| Email alerts | `EMAIL_FROM`, `ALERT_TO_EMAIL` and either `RESEND_API_KEY` or `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`. See the example file for team overrides. |
| Slack alerts | `SLACK_WEBHOOK_URL` and the specialist webhook names in the example file. |

**Demo boundaries.** The ERP, social posts, refunds and cancellations are simulated. The four channel endpoints accept events from the dashboard or an adapter. They do not automatically collect messages from real accounts. Attachments are represented by filenames. Demo delivery keeps outbound alerts local. Gemini calls still use provider quota.

### Connecting an adapter

POST JSON to `/eve/v1/inbound/{email,webchat,instagram,x}` using the appropriate channel path. Send the configured credential in `x-support-operator`. Include `text` and a stable `sourceEventId`. Supply `threadId` and ISO `occurredAt` when available. Show only `customerReply` to the buyer. A web chat adapter confirms presentation via POST to `/eve/v1/inbound/replies/{eventKey}/delivered`.

## Verification

| Command | What it checks |
| --- | --- |
| `npm test` | TypeScript and isolated integration checks, including replay, safety priority, ERP conflicts, stale approvals and acknowledgement escalation. |
| `npm run build` | Compiles the Eve application. |
| `npm run test:gemini` | Exercises one synthetic live conversation with model credentials. Consumes quota. |
| `npm run eval` | Evaluates model judgment on additional scenarios. Run with MCP available and isolated demo data. |

### Troubleshooting

- **The complaint was accepted but no answer appeared.** Inspect the saved case and **Conversations**. Acceptance confirms intake. If model work failed, assign the case for human review.
- **The provider returned 429.** One complaint may trigger several model steps or retries. Check the active provider and model. [Request pacing](agent/lib/request-budget.ts) can slow local calls but cannot increase provider quotas.
- **The dashboard is unavailable.** Check both startup messages and the URL printed by the runner. Direct Gemini does not replace a stopped Eve server.
- **An approval disappeared.** Check the case history for a newer message, legal hold or resolved state before requesting another draft.
