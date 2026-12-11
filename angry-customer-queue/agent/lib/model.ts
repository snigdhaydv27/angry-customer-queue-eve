import { google } from "@ai-sdk/google";

const modelId = process.env.EVE_MODEL_ID?.trim().replace(/^google\//, "") || "gemini-3.5-flash-lite";
export const useDirectGoogle =
  !process.env.AI_GATEWAY_API_KEY?.trim() && Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim());

export const geminiModel = useDirectGoogle ? google(modelId) : `google/${modelId}`;
