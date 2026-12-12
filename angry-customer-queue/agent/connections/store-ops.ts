import { defineMcpClientConnection } from "eve/connections";
import { storeOpsUrl } from "../lib/store-ops-client";

/**
 * Local Zero-Cost Enterprise Store Operations MCP Connection.
 * Connects to `mcp-server/server.mjs` (Streamable HTTP MCP server on port 3100)
 * exposing order verification, refund UTR lookup, unified case queue, and spike analytics.
 *
 * Easily swappable in production for Razorpay / Shopify / Zendesk / Linear MCP servers
 * by setting STORE_OPS_MCP_URL.
 */
export default defineMcpClientConnection({
  url: storeOpsUrl,
  protocolVersionDiscovery: false,
  tools: { block: ["send_internal_escalation", "mcp_get_order_and_refund", "mcp_list_prioritized_queue"] },
  description:
    "Store Ops MCP: look up orders, refund records, Instagram reach, prioritized cases, and emerging product spikes.",
});
