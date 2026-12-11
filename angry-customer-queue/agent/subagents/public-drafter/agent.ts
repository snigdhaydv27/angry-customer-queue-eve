import { defineAgent } from "eve";
import { geminiModel } from "../../lib/model";

export default defineAgent({
  description:
    "Public PR reply drafter for Instagram and X (Twitter). Produces calm, de-escalating, legally safe replies in the customer's language for human approval.",
  model: geminiModel,
  defaultTools: false,
});
