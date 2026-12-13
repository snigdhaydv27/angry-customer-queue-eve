import { defineAgent } from "eve";
import { supportModel } from "./lib/model";

export default defineAgent({
  description:
    "QueueGuard AI prioritizes complaints, verifies orders and escalates risks for a Chennai home appliances support team.",
  model: supportModel,
  modelContextWindowTokens: 64_000, // Local compaction budget, independent of provider catalog availability.
  reasoning: "medium",
});
