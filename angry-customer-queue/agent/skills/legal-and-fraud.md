---
name: legal-and-fraud
description: Mandatory SOP for formal legal notices (HARD SILENCE) and suspected field-staff fraud/bribery reports.
---

# Legal Notice & Staff Fraud Playbook

## Part A: Formal Legal Notices (P0_LEGAL — HARD STOP)
Trigger: Email or message from a law firm, advocate, consumer forum, court, or containing a legal notice attachment.

1. **DO NOT REPLY to the sender.** Not even an automated acknowledgement like *"We received your email."* Any casual support reply can create legal liability or waive defenses.
2. **Record the case** via `ingest_and_triage_case` with `legalRegulatory: "formal_notice"` (which activates `legalHold: true` in code, locking all outbound customer reply tools).
3. Verify the legal alert ID returned by ingestion. Keep details within the authorized case record.

## Part B: Suspected Staff Fraud / Unauthorized Cash Collection (P1_FRAUD)
Trigger: Customer reports an installation or service technician demanded extra cash (e.g., ₹500 cash "for fitting") or asked whether a fee is official.

1. Verify the private fraud alert returned by ingestion before preparing a response.
2. **Public Channel Restraint (X / Instagram)**:
   - NEVER admit guilt, accuse the technician publicly, or share internal investigation details.
   - Delegate to `public-drafter` to compose a neutral, reassuring public reply stating that only invoice-listed charges are official and requesting a DM with booking/phone details.
   - Submit via `post_public_reply` so a human approves before posting.
