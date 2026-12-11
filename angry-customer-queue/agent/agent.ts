import { defineAgent } from "eve";
import { supportModel, fixtureContextWindow } from "./lib/model";

export default defineAgent({
  description:
    "Risk-first multi-channel customer complaint triage, verification, and escalation agent for Nandini's Chennai home appliances support team.",
  model: supportModel,
  modelContextWindowTokens: fixtureContextWindow,
  reasoning: "medium",
});
