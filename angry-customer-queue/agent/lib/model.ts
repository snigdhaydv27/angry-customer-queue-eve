import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGateway, wrapLanguageModel } from "ai";
import { pacedFetch, providerFetch, modelLane } from "./request-budget";

// Use the same provider and rate budget for all Eve agents.
const modelId = process.env.EVE_MODEL_ID?.trim().replace(/^google\//, "") || "gemini-3.5-flash-lite";
export const useDirectGoogle =
  !process.env.AI_GATEWAY_API_KEY?.trim() && Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim());
const primary = useDirectGoogle
  ? createGoogleGenerativeAI({ fetch: pacedFetch })(modelId)
  : createGateway({ fetch: pacedFetch })("google/" + modelId);

// Route using the current structured SDK user message, before provider serialization.
// A secondary account is only used when the operator explicitly enables failover.
const secondary =
  process.env.SUPPORT_MODEL_FAILOVER === "1" &&
  process.env.AI_GATEWAY_API_KEY?.trim() &&
  process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim()
    ? createGoogleGenerativeAI({ fetch: providerFetch("secondary") })(modelId)
    : undefined;

function laneFor(prompt: readonly { role: string; content: unknown }[]) {
  const content = [...prompt].reverse().find((m) => m.role === "user")?.content;
  const text = Array.isArray(content) ? content.find((p) => p.type === "text")?.text : "";
  if (typeof text !== "string" || !text.startsWith("[INBOUND COMPLAINT EVENT]\n")) return "review";
  const lane = /^assessmentLane: (urgent|routine|review)$/m.exec(text)?.[1];
  return lane === "urgent" || lane === "routine" ? lane : "review";
}
async function tryProvider<T>(
  primaryCall: () => PromiseLike<T>,
  backup: () => PromiseLike<T>,
  signal?: AbortSignal,
) {
  try {
    return await primaryCall();
  } catch (error) {
    if (
      !secondary ||
      signal?.aborted ||
      !/quota|cooldown|429|rate.limit|temporarily unavailable/i.test(String(error))
    )
      throw error;
    return await backup();
  }
}
export const supportModel = wrapLanguageModel({
  model: primary,
  middleware: {
    specificationVersion: "v4",
    wrapGenerate: ({ doGenerate, params }) =>
      modelLane.run(laneFor(params.prompt), () =>
        tryProvider(doGenerate, () => secondary!.doGenerate(params), params.abortSignal),
      ),
    wrapStream: ({ doStream, params }) =>
      modelLane.run(laneFor(params.prompt), () =>
        tryProvider(doStream, () => secondary!.doStream(params), params.abortSignal),
      ),
  },
});
