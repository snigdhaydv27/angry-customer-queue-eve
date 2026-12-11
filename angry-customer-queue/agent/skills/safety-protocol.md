---
name: safety-protocol
description: Immediate <5 minute hazard containment SOP for sparking, burning smell, electric shock, smoke, or gas/overheating appliance complaints.
---

# Emergency Appliance Safety Protocol (P0)

Use this playbook immediately whenever a customer reports **sparks, burning smell, electric shock, smoke, overheating, tripped MCB/breaker, or leaking hot water/gas**—even if their tone is calm and even if they did not provide an order number.

## Immediate Actions (First 5 Minutes)
1. **Do NOT ask for an order number before giving safety instructions.**
2. **Call `send_immediate_safety_response`** with clear, calm, step-by-step containment instructions in the customer's language:
   - **Step 1**: Switch OFF the wall socket / main MCB breaker immediately (only if dry and safe to touch; do NOT touch the appliance body if wet or sparking).
   - **Step 2**: Unplug the appliance once power is cut and keep children and family members away from the area/bathroom.
   - **Step 3**: Do NOT switch the appliance back on until a certified technician inspects it.
   - **Step 4**: Ask for their **phone number, city/address, and order number (if handy)** so the emergency Field Safety engineer can contact them immediately.
   - **Strict Guardrail**: Do NOT promise refunds, replacements, or compensation in this automated safety reply.
3. **Call `send_urgent_alert`** targeting `#field-safety` with priority `P0_SAFETY`, highlighting vulnerable occupants (e.g., small kids at home) and requesting an immediate callback within 5 minutes.
