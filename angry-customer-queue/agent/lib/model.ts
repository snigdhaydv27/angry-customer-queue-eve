import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGateway } from "ai";
import { pacedFetch } from "./request-budget";

// Use the same provider and rate budget for all Eve agents.
const modelId = process.env.EVE_MODEL_ID?.trim().replace(/^google\//, "") || "gemini-3.5-flash-lite";
export const useDirectGoogle =
  !process.env.AI_GATEWAY_API_KEY?.trim() && Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim());
export const supportModel = useDirectGoogle
  ? createGoogleGenerativeAI({ fetch: pacedFetch })(modelId)
  : createGateway({ fetch: pacedFetch })("google/" + modelId);
