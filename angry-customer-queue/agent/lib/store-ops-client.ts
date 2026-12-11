export const storeOpsUrl = process.env.STORE_OPS_MCP_URL || "http://127.0.0.1:3100/mcp";

export async function callStoreOps<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const response = await fetch(storeOpsUrl, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    signal: AbortSignal.timeout(name === "send_internal_escalation" ? 12_000 : 1800),
    redirect: "error",
  });
  if (!response.ok) throw new Error("Store Ops MCP is unavailable.");
  const rpc = await response.json();
  if (rpc.error || rpc.result?.isError || typeof rpc.result?.content?.[0]?.text !== "string") {
    throw new Error("Store Ops MCP returned a tool error.");
  }
  const output = JSON.parse(rpc.result.content[0].text);
  if (output?.error && !output?.status) throw new Error("Store Ops MCP returned a tool error.");
  return output as T;
}
