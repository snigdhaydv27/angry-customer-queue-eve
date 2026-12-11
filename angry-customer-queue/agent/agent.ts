import { defineAgent } from "eve";
import { geminiModel } from "./lib/model";

export default defineAgent({
  description:
    "Risk-first multi-channel customer complaint triage, verification, and escalation agent for Nandini's Chennai home appliances support team.",
  model: geminiModel,
  reasoning: "medium",
});
