import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

export const storeOpsUrl = process.env.STORE_OPS_MCP_URL || "http://127.0.0.1:3100/mcp";

export async function callStoreOps<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const client = new Client({ name: "support-tools", version: "1.0.0" });
  const signal = AbortSignal.timeout(name === "send_internal_escalation" ? 12_000 : 3500);
  const transport = new StreamableHTTPClientTransport(new URL(storeOpsUrl), {
    requestInit: {headers:{Authorization:"Bearer "+(process.env.STORE_OPS_KEY ?? "")}},
    fetch: (url, init) =>
      fetch(url, {
        ...init,
        redirect: "error",
        signal: init?.signal ? AbortSignal.any([init.signal, signal]) : signal,
      }),
  });
  try {
    await client.connect(transport);
    const result = await client.callTool({ name, arguments: args }, undefined, { signal });
    const first = Array.isArray(result.content) && result.content[0];
    if (result.isError || first?.type !== "text") throw Error("Store Ops tool error");
    return JSON.parse(first.text) as T;
  } finally {
    await client.close();
  }
}
