import { defineMcpClientConnection } from "eve/connections";
import { storeOpsUrl } from "../lib/store-ops-client";

// Expose aggregate signals to Eve. Only event-bound tools may read private
// orders or dispatch alerts through the SDK client.
export default defineMcpClientConnection({
  url: storeOpsUrl,
  headers: { Authorization: "Bearer "+(process.env.STORE_OPS_KEY ?? "") },
  protocolVersionDiscovery: false,
  tools: { block: ["send_internal_escalation", "mcp_get_order_and_refund", "mcp_list_prioritized_queue"] },
  description: "Store Ops MCP: Instagram reach and emerging product spikes.",
});
