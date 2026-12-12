import { defineAgent } from "eve";
import { supportModel } from "../../lib/model";

export default defineAgent({
  description:
    "Isolated risk triage specialist that scores complaint severity across 6 orthogonal dimensions independent of anger or tone, returning strict JSON.",
  model: supportModel,
  modelContextWindowTokens: 64_000, // Local compaction budget, independent of provider catalog availability.
  defaultTools: false,
});
