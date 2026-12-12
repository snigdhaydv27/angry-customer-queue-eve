import { defineAgent } from "eve";
import { supportModel } from "./lib/model";

export default defineAgent({
  description:
    "Risk-first multi-channel customer complaint triage, verification, and escalation agent for Nandini's Chennai home appliances support team.",
  model: supportModel,
  modelContextWindowTokens: 64_000, // Local compaction budget, independent of provider catalog availability.
  reasoning: "medium",
});
