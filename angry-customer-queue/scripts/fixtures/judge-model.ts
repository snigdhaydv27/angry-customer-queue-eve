import { randomUUID } from "node:crypto";
import { calculate } from "./judge-scenarios";

function fixtureResponse({ prompt }: { prompt: readonly { role: string; content: unknown }[] }) {
  const userIndex = prompt.map((message) => message.role).lastIndexOf("user");
  const user = prompt[userIndex];
  const text =
    user && Array.isArray(user.content) ? user.content.map((item) => item.text ?? "").join("\n") : "";
  return calculate(text, JSON.stringify(prompt.slice(userIndex + 1)));
}

export const judgeModel = {
  specificationVersion: "v3",
  provider: "support-fixture",
  modelId: "scripted-judge",
  supportedUrls: {},
  async doGenerate() {
    throw new Error("Judge fixtures use streaming.");
  },
  async doStream(options) {
    const next = fixtureResponse(options);
    const id = randomUUID();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue({ type: "stream-start", warnings: [] });
        if ("tool" in next) {
          controller.enqueue({
            type: "tool-call",
            toolCallId: id,
            toolName: next.tool,
            input: JSON.stringify(next.input),
          });
        } else {
          controller.enqueue({ type: "text-start", id });
          controller.enqueue({ type: "text-delta", id, delta: next.text });
          controller.enqueue({ type: "text-end", id });
        }
        controller.enqueue({
          type: "finish",
          usage: { inputTokens: { total: 1, noCache: 1 }, outputTokens: { total: 1, text: 1 } },
          finishReason: { unified: "tool" in next ? "tool-calls" : "stop" },
        });
        controller.close();
      },
    });
    return { stream };
  },
} satisfies import("@ai-sdk/provider").LanguageModelV3;
