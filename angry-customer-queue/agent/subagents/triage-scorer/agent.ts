import { defineAgent } from "eve";
import { geminiModel } from "../../lib/model";

export default defineAgent({
  description:
    "Isolated risk triage specialist that scores complaint severity across 6 orthogonal dimensions independent of anger or tone, returning strict JSON.",
  model: geminiModel,
  defaultTools: false,
});
