# Optional adapter setup

The judge demo needs none of these integrations. For a private installation, explicitly set SUPPORT_DEMO_MODE to 0 and configure named operators. Keep Eve and Store Ops behind a trusted boundary. The development server is for local use. Live state is stored in the live subfolder of SUPPORT_DATA_DIR, which defaults to data. Use the same storage and STORE_OPS_KEY for both processes. Protect SQLite, logs and backups as customer data.

All paths below start with /eve/v1/inbound. Send JSON for POST requests. Use distinct secrets for each integration. Never put provider or service credentials in the browser.

## Channel input

Send POST /email, /webchat, /instagram or /x with SUPPORT_ADAPTER_KEY in the x-support-operator header. Supply text and a stable sourceEventId. For social channels use the original post or comment ID and senderHandle. Include authenticated senderEmail for private order verification, threadId for conversations, orderId when known and occurredAt with a timezone when available. Verify identity and platform signatures upstream. Enable SUPPORT_TRUST_ADAPTER_METRICS only if the adapter independently verifies followers and likes.

Use eventKey from the response to poll GET /replies/:eventKey for delayed webchat guidance. After delivery send POST /replies/:eventKey/delivered. A delivery receipt leaves the case open.

## Order feed

Use SUPPORT_RECORDS_KEY as a Bearer token for POST /records/orders. Send a complete [OrderRecord](../agent/lib/store.ts) with numeric-string orderId, positive integer recordVersion and a refund object even when its status is none. See the [validation schema](../agent/lib/bridge.ts) for required fields. Increase recordVersion whenever evidence changes. Success returns 204, invalid records return 400 and older or repeated versions return 409. A newer snapshot supersedes unclaimed finance work. Reverify the order before requesting another decision.

## Approved handoffs

Use SUPPORT_DISPATCH_KEY as a Bearer token from a backend worker. Both backend routes reject browser Origin headers. GET /dispatch lists eligible IDs. POST /dispatch/:actionId with {"operation":"claim"} returns one approved item once. Persist the claim and deduplicate downstream by actionId. Use the same URL with {"operation":"completed","reference":"provider-reference"} or a failed operation to record the result. A lost claim response requires manual reconciliation. Do not retry an external side effect blindly.

A public_reply contains approved text and the target. A finance_review_only item is a referral for independent verification. Completion records the referral, never settlement. No external worker or payment processor ships with this project. A subsequent complaint cannot recall an action already handed off.

## Other options

See [.env.example](../.env.example) for specialist Slack webhooks, mail transport, Meta and provider settings. SUPPORT_MODEL_RPM budgets requests per minute. SUPPORT_MODEL_FAILOVER permits a second provider for eligible gateway failures when both provider keys are configured. Enable it only if both providers may receive customer content. The minute sweep flags unassessed work. Operators can review it during an outage.
