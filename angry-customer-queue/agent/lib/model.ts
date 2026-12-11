import { google } from "@ai-sdk/google";
import { judgeModel } from "./judge-model";

const modelId = process.env.EVE_MODEL_ID?.trim().replace(/^google\//, "") || "gemini-3.5-flash-lite";
export const useDirectGoogle =
  !process.env.AI_GATEWAY_API_KEY?.trim() && Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim());

export const geminiModel = useDirectGoogle ? google(modelId) : `google/${modelId}`;
export const useJudgeFixture = process.env.SUPPORT_DEMO_MODE === "1" && process.env.SUPPORT_JUDGE_FIXTURE_MODEL === "1";
export const supportModel = useJudgeFixture ? judgeModel : geminiModel;
export const fixtureContextWindow = useJudgeFixture ? 64_000 : undefined;
