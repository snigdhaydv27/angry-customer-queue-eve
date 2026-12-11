import { defineEvalConfig } from "eve/evals";

export default defineEvalConfig({
  // Run sequentially to keep shared demo store deterministic across test cases
  maxConcurrency: 1,
});
