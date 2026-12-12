import { defineAgent } from "eve";
import { supportModel } from "../../lib/model";

export default defineAgent({
  description:
    "Public PR reply drafter for Instagram and X (Twitter). Produces calm, de-escalating, legally safe replies in the customer's language for human approval.",
  model: supportModel,
  modelContextWindowTokens: 64_000, // Local compaction budget, independent of provider catalog availability.
  defaultTools: false,
});
