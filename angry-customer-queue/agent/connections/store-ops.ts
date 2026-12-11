import { defineMcpClientConnection } from "eve/connections";

/**
 * Local Zero-Cost Enterprise Store Operations MCP Connection.
 * Connects to `mcp-server/server.mjs` (Streamable HTTP MCP server on port 3100)
 * exposing order verification, refund UTR lookup, unified case queue, and spike analytics.
 *
 * Easily swappable in production for Razorpay / Shopify / Zendesk / Linear MCP servers
 * by setting STORE_OPS_MCP_URL.
 */
export default defineMcpClientConnection({
  url: process.env.STORE_OPS_MCP_URL || "http://localhost:3100/mcp",
  description:
    "Enterprise Store Ops MCP Server: look up orders, refund UTR settlement records, open multi-channel cases, and emerging product defect spikes.",
});
