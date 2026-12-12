# Problem 22: The Angry Customer Queue (`eve` Agent)

## Judge quick start

Requires Node.js 24+. Run `npm install`, then `npm run judge:verify`. This starts isolated local Eve and Store Ops servers and tests saved queue order, MCP evidence, email outbox state, approvals, and the P0 acknowledgement schedule. The command uses a scripted model and labelled integration fixtures, so it needs no model, Meta, or email credentials. Run `npm run eval` with a model configured to evaluate model judgement on additional complaints.

## Approve an action or acknowledge an alert

1. Start the app with `npm run dev`, open [Control Room](http://localhost:2000/eve/v1/inbound/dashboard), and submit the Divya Instagram example.
2. When Eve pauses, open **Queue, alerts & outbox → Approvals**. Review the case version and the exact proposed action. Click **Approve** or **Deny**. The Control Room answers the original Eve interaction, which resumes the parked turn. If another message has changed the case, the old request is denied and a new draft is required.
3. For internal alerts, open **Team alerts → Acknowledge alert** when someone takes ownership. Internal escalations go out immediately. The P0 schedule checks every minute for alerts still unacknowledged after five minutes and escalates once. In `eve dev`, click **Check P0 acknowledgements** to run the schedule on demand. Automatic cron execution is available in the built app served by `eve start`.

The dashboard shell is public. Data, mutations, inbound submissions, and delivery acknowledgements require the `x-support-operator` header. On loopback the dashboard supplies an empty header for local demos. For a team, configure `SUPPORT_OPERATOR_KEYS` as a JSON object mapping each operator name to a unique secret, then enter your own key under Approvals. A single operator can use `SUPPORT_OPERATOR_KEY` with `SUPPORT_OPERATOR_NAME`. Customer-facing clients should submit through a trusted server-side channel adapter that authenticates the sender. Keep these credentials off customer devices.

Adapters must reuse the provider event ID as `sourceEventId` or `Idempotency-Key` for every redelivery. A repeated ID returns the existing receipt. Different content under the same ID returns HTTP 409. A private chat adapter displays only `customerReply`, then confirms presentation with `POST /eve/v1/inbound/replies/{eventKey}/delivered`. The separate `reply` is the operator's triage summary. Use the same event ID to retrieve guidance prepared after asynchronous intake. Email receipts distinguish preview, acceptance and delivery. Public posts and payments remain simulated.

The local store uses a SQLite writer lock alongside its JSON snapshot. All workers must share the same local data directory. The P0 schedule retries failed specialist and follow-up deliveries and flags unassessed intake for human review. Configure each Slack destination using its own `SLACK_WEBHOOK_<TEAM>` from `.env.example`. The legacy `SLACK_WEBHOOK_URL` is used only for Nandini's triage channel.

## Live integrations

- **Instagram.** Set `META_INSTAGRAM_ACCOUNT_ID` and `META_INSTAGRAM_ACCESS_TOKEN` for Meta Business Discovery, with optional `META_GRAPH_VERSION`. The trace distinguishes verified Meta follower counts, demo input, and unavailable reach. [Meta Business Discovery](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/business-discovery)
- **Email.** Set `RESEND_API_KEY`, `EMAIL_FROM`, and `ALERT_TO_EMAIL` for a live inbox. Optional team overrides are listed in `.env.example`. Trigger a synthetic safety complaint, then open **Email outbox** for the case's provider message ID. Click **Check delivery** to retrieve the current status from Resend. SMTP can show provider acceptance. Set `SUPPORT_DEMO_MODE=1` to keep alerts in the demo outbox. [Resend delivery lookup](https://resend.com/docs/api-reference/emails/retrieve-email)

A risk-first, multi-channel customer complaint triage and escalation agent built with **`eve`** for Nandini's 6-person home appliances support team in Chennai.

Instead of working complaints FIFO across four separate channels (Email, Website Chat, Instagram, X), the agent consolidates repeat messages into one unified case store, verifies customer claims against ERP order/refund records, strips emotional tone bias from urgency scoring, enforces hard safety/legal red lines in code, and pauses behind Human-in-the-Loop approvals before anything is posted publicly, refunded, or cancelled.

---

## `eve` Features Used & Why

Memory and sandbox setup are intentionally omitted (out of scope per guidelines). Every feature included maps directly to a concrete operational risk:

| `eve` Feature | File(s) | Why It Fits This Problem |
| :--- | :--- | :--- |
| **Root Agent & Instructions** | `agent/agent.ts`, `agent/instructions.md` | Gemini Flash handles triage and delegation with guardrails for P0 safety, Legal Hard Silence, and prompt-injection isolation. |
| **Subagents (Isolated)** | `agent/subagents/triage-scorer/`, `agent/subagents/public-drafter/` | `triage-scorer` evaluates 6 orthogonal risk dimensions independent of anger/ALL-CAPS tone; `public-drafter` keeps X/IG replies de-escalating, concise, and legally safe in the customer's language. |
| **Custom Multi-Channel & Control Room** | `agent/channels/inbound.ts` | Unified webhook endpoints (`/email`, `/webchat`, `/instagram`, `/x`) with `turnPolicy: "queue"` to prevent race conditions + a zero-setup **Live Control Room Dashboard** at `/eve/v1/inbound/dashboard`. |
| **MCP Connection** | `agent/connections/store-ops.ts`, `mcp-server/server.mjs` | Local Streamable HTTP MCP server exposing ERP orders, refund UTR settlement records, prioritized queue, and spike detection—easily swappable for real Razorpay/Shopify/Zendesk MCP servers. |
| **Tools + Human-in-the-Loop (`always()`)** | `agent/tools/*.ts` | Deterministic Lexicographic Priority Engine (`P0_SAFETY` / `P0_LEGAL` > `P1_FRAUD` > `P1_PR_VIRAL` > `P2_CONFLICT` > `P3_SIMPLE_FIX`), two-tier PII-safe identity resolution, versioned draft invalidation on intent flips, and `always()` HITL gates on `post_public_reply`, `process_refund_or_cancel`, and `send_customer_email`. |
| **Skills (On-Demand)** | `agent/skills/safety-protocol.md`, `legal-and-fraud.md`, `appliance-troubleshooting.md` | Loaded only when relevant so Nandini can update SOPs in Markdown without bloating every prompt. |
| **Schedules** | `agent/schedules/sla-sweep.ts`, `daily-product-digest.ts` | Handler-form crons (IST timezone) for 15-minute SLA/spike sweeps and EOD Product team digests without stalling on HITL prompts. |
| **Hooks & Evals** | `agent/hooks/audit-and-guard.ts`, `evals/*.eval.ts` | Compliance audit trail (`data/audit.jsonl`) + automated evals proving Lakshmi > `@divya.cooks`, Legal = 0 replies, Mohit UTR conflict detection, and unseen dynamic Hinglish shock detection. |

---

## Environment Variables Needed (Names Only)

Copy `.env.example` to `.env.local` for a new checkout. An existing `AI_GATEWAY_API_KEY` works with the new Gemini model.

- **Vercel AI Gateway (default):** Set `AI_GATEWAY_API_KEY` to use `google/gemini-3.5-flash-lite`. If both API key variables are empty, use `/login` in `eve dev`. Gateway calls use [Vercel AI Gateway pricing](https://vercel.com/ai-gateway/models/google/gemini-3.5-flash-lite).
- **Direct Gemini API:** Leave `AI_GATEWAY_API_KEY` empty and set `GOOGLE_GENERATIVE_AI_API_KEY` to a key from a free-tier project in [Google AI Studio](https://aistudio.google.com/apikey).
- **Optional model override:** Set `EVE_MODEL_ID` to a Gemini model ID such as `gemini-3.5-flash-lite` or `google/gemini-3.5-flash-lite`.
- **Optional MCP override:** `STORE_OPS_MCP_URL` *(defaults to `http://localhost:3100/mcp`)*
- **Optional real Email alerts (auto-falls back to Local Email Outbox tab if unset):** `RESEND_API_KEY`, `EMAIL_FROM` **or** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, plus `ALERT_TO_EMAIL`
- **Slack alerts:** Configure each specialist destination using its corresponding webhook in `.env.example`.

Use the bundled demo complaints or other synthetic data on the direct Gemini API free tier. Google may use its free-tier inputs and outputs to improve its products. [Gemini API terms](https://aistudio.google.com/docs/terms)

---

## How to Run & Demonstrate

### 1. Install & Start (Single Command)
Requires **Node.js 24+**.
```bash
npm install
npm run dev
```
This starts both the local **Store Ops MCP Server** (`http://localhost:3100/mcp`) and the **`eve` Agent Server** (`http://localhost:2000`).

### 2. Open Nandini's Live Control Room
Open **`http://localhost:2000/eve/v1/inbound/dashboard`** in your browser:
- **Preset Morning Queue:** Click **"▶ Fire All 8 Morning Complaints"** (or run `npm run demo:morning-queue` in another terminal) to send all 8 complaints in arrival order and watch the queue re-order by true risk with expandable **Decision Traces**.
- **Dynamic Unseen Test Cases:** To test ERP verification, save a custom order in **ERP test orders** with a customer email. Submit an email or web chat complaint with the same order ID and email. The form displays the saved address even when you let it generate a demo address.
- **Demonstrate Schedules On Demand:** Click **"⏰ Run 15m SLA Sweep"** or **"📊 Run EOD Digest"**, or trigger via `curl`:
  ```bash
  curl -X POST http://localhost:2000/eve/v1/dev/schedules/sla-sweep
  curl -X POST http://localhost:2000/eve/v1/dev/schedules/daily-product-digest
  ```

### 3. Run Automated Evals
```bash
npm run eval
```

---

## Example Conversations

### Example 1: Calm Physical Safety Hazard Beats Anger (`Lakshmi R.`)
> **Inbound (`webchat` · Lakshmi R.):** *"geyser making sparking sound and burning smell, is it safe to use?? have small kids at home"*
>
> **Agent Actions:**
> 1. `triage-scorer` detects `tone: "calm"` + `physicalSafety: "critical"` -> flags **Tone vs. Risk Override**.
> 2. `ingest_and_triage_case` assigns **`P0_SAFETY` (Score: 1000)**—above `@divya.cooks` (12,000 followers).
> 3. Alerts Field Safety immediately and loads the `safety-protocol` skill to record a demo response. The alert shows its delivery state and acknowledgement.
>
> **Immediate Reply to Lakshmi:**
> *"Please do NOT use the geyser right now. If it is dry and safe, switch OFF the wall switch and main MCB breaker immediately, unplug the unit, and keep children away from the bathroom. Please share your phone number and area/address so our emergency Field Safety engineer can call you within 5 minutes."*

### Example 2: Legal Notice Hard Silence & Intent Flip Consolidation (`Law Firm` + `Arun Prakash`)
> **Inbound (`email` · Mehta & Associates Law Firm · Attachment: `legal_notice_washing_machine.pdf`):** *"On behalf of our client, regarding the defective washing machine..."*
>
> **Agent Actions:**
> - Assigns **`P0_LEGAL` (`legalHold: true`)**.
> - Calls `send_urgent_alert(#legal-urgent)` only. **Zero outbound reply tools called** (and code-blocked if attempted).
>
> **Inbound (`email` · Arun Prakash · 4th email 10 mins later):** *"Forget it. Cancel the order and refund me."*
>
> **Agent Actions:**
> - `ingest_and_triage_case` **auto-merges** into `CASE-1001` (`Order #88213`), increments to `v4`, switches `activeIntent` from `status_update` -> `cancel_refund`, and marks any prior pending status-update draft as **`SUPERSEDED`**.
> - Pauses on **`process_refund_or_cancel` (HITL `always()`)** awaiting Nandini's approval before cancelling dispatch and issuing the ₹36,990 refund.
