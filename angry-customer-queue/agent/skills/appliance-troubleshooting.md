---
name: appliance-troubleshooting
description: Quick, safe troubleshooting steps for low-risk queries (AC remote, mixer overload reset, general appliance usage) in English, Hindi, Hinglish, or Tamil.
---

# Safe Self-Service Troubleshooting Playbook (P3)

Use this skill ONLY when `physicalSafety === "none"`, `legalRegulatory === "none"`, and `staffFraudMisconduct === "none"`. Always reply in the **customer's own language and tone**.

## 1. AC Remote Not Working (Even After New Batteries)
Walk the customer through 4 quick checks (in Hinglish if they wrote in Hinglish like Sunita):
1. **Battery polarity & plastic strip**: Check `+ / -` alignment and ensure there is no tiny plastic tab or corrosion on the spring. Try a fresh pair of AAA batteries (sometimes one cell in a new pack is weak).
2. **Phone Camera IR Test (Most Reliable)**: Open the smartphone camera, point the top IR bulb of the remote at the lens, and press the Power button.
   - If you see a **purple/white blinking light** on the phone screen -> remote is working; the issue is the AC receiver or wall MCB power.
   - If **no light blinks** -> remote is faulty or locked.
3. **Child Lock / Reset**: Press and hold `+` and `-` temperature buttons together for 3 seconds (unlocks Child Lock), or press the pinhole `RESET` button if present.
4. **AC Indoor Unit Power Cycle**: Turn off the AC wall switch for 60 seconds and switch it back ON, then try the emergency Power button under the indoor front flap.
5. **Human Handoff Offer**: Add a warm closing line: if it still doesn't work, reply with your order number / city and our support team will step in right away.

## 2. General Unseen Appliance Fallback (Dynamic Queries)
For any other safe, non-electrical-hazard usage question (e.g., mixer overload trip button at the base, washing machine child-lock icon, air fryer basket seating):
- Provide **2–4 safe, non-destructive external checks** (power outlet check, overload reset button, door/lid latch alignment, filter cleaning).
- **NEVER** advise opening screwed panels, touching internal wiring, or bypassing safety interlocks.
- If the symptom involves heat, sparks, smell, or leaks, immediately abort troubleshooting and switch to `safety-protocol`.
