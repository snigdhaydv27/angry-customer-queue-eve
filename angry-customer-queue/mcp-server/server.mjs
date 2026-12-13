import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { timingSafeEqual } from "node:crypto";
import http from "node:http";
import { readStore, isActive, sortCasesByPriority, detectProductSpikes } from "../agent/lib/store.ts";
import { sendEmail } from "../agent/lib/email-transport.mts";
import { lookupInstagramReach } from "./instagram.mjs";

const PORT = Number(process.env.MCP_PORT || 3100);
const teamNames = new Set([
  "field-safety",
  "legal-urgent",
  "fraud-ops",
  "nandini-triage",
  "product-digest",
  "duty-manager",
]);

const TOOLS = [
  {
    name: "lookup_instagram_reach",
    description:
      "Read the follower count of an eligible Instagram professional account, with its evidence source.",
    inputSchema: { type: "object", required: ["handle"], properties: { handle: { type: "string" } } },
  },
  {
    name: "send_internal_escalation",
    description: "Send a case alert to a configured internal team inbox.",
    inputSchema: {
      type: "object",
      required: ["caseId", "team"],
      properties: {
        caseId: { type: "string" },
        team: { type: "string", enum: [...teamNames] },
        incidentId: { type: "string" },
        followUp: { type: "boolean" },
      },
    },
  },
  {
    name: "mcp_get_order_and_refund",
    description: "Fetch local demo order, technician assignment, and refund UTR status by orderId or email.",
    inputSchema: {
      type: "object",
      properties: {
        orderId: { type: "string" },
        email: { type: "string" },
      },
    },
  },
  {
    name: "mcp_list_prioritized_queue",
    description: "Return all open customer support cases sorted by risk tier and urgency sub-score.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "mcp_list_defect_spikes",
    description: "Detect emerging defect clusters (>= 3 cases on same product/symptom within 24 hours).",
    inputSchema: { type: "object", properties: {} },
  },
];

async function executeTool(name, args = {}) {
  if (name === "lookup_instagram_reach") return lookupInstagramReach(args.handle);
  if (name === "send_internal_escalation") {
    const supportCase = readStore((s) => s.cases[0], { caseId: args.caseId });
    if (!supportCase || !teamNames.has(args.team))
      return { error: "A known case and internal team are required." };
    const { caseId } = supportCase;
    const priorityTier =
      args.team === "legal-urgent" && supportCase.legalHold ? "P0_LEGAL" : supportCase.priorityTier;
    const teamKey = args.team.toUpperCase().replaceAll("-", "_");
    const to =
      process.env[`ALERT_TO_${teamKey}`] || process.env.ALERT_TO_EMAIL || `${args.team}@brand-ops.local`;
    const subject = `[${priorityTier}] ${args.followUp ? "Unacknowledged alert for" : "Review"} ${caseId}`;
    const body = `Open case ${caseId} in the Support Control Room and acknowledge the alert when you take ownership.`;
    const receipt = await sendEmail({
      to,
      subject,
      body,
      idempotencyKey: `support/${caseId}/${supportCase.createdAt}/${priorityTier}/${args.incidentId || "initial"}/${args.team}/${args.followUp ? "follow-up" : "initial"}`,
    });
    return { to, subject, body, receipt };
  }
  if (name === "mcp_get_order_and_refund") {
    const cleanId = args.orderId ? String(args.orderId).replace(/^#/, "").trim() : null;
    const orders = readStore((s) => s.orders);
    const matches = orders.filter(
      (o) =>
        args.email &&
        (!cleanId || o.orderId === cleanId) &&
        (!args.email || o.customerEmail.toLowerCase() === String(args.email).trim().toLowerCase()),
    );
    return matches.length === 1
      ? matches[0]
      : { found: false, identityMismatch: Boolean(cleanId && args.email && orders.some(o => o.orderId === cleanId)), message: "No unique order found. Confirm the order number." };
  }
  if (name === "mcp_list_prioritized_queue") {
    return sortCasesByPriority(readStore((s) => s.cases, { tokens: ["active"] }).filter(isActive));
  }
  if (name === "mcp_list_defect_spikes") return detectProductSpikes(readStore((s) => s.cases));
  return { error: `Unknown MCP tool: ${name}` };
}

const server = http.createServer(async (req, res) => {
  if (req.headers.origin || !["127.0.0.1:" + PORT, "localhost:" + PORT].includes(req.headers.host)) {
    res.writeHead(403).end();
    return;
  }
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, service: "store-ops-mcp" }));
    return;
  }

  const expected = Buffer.from("Bearer " + (process.env.STORE_OPS_KEY || ""));
  const submitted = Buffer.from(req.headers.authorization || "");
  if (!process.env.STORE_OPS_KEY || submitted.length !== expected.length || !timingSafeEqual(submitted, expected))
    return res.writeHead(401).end();
  if (req.url !== "/mcp") return res.writeHead(404).end();
  if (req.method !== "POST") return res.writeHead(405, { Allow: "POST" }).end();

  // Each request uses a stateless Streamable HTTP transport.
  const mcp = new Server({ name: "store-ops-mcp", version: "1.0.0" }, { capabilities: { tools: {} } });
  mcp.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));
  mcp.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    const result = await executeTool(params.name, params.arguments);
    return { content: [{ type: "text", text: JSON.stringify(result) }], isError: Boolean(result.error) };
  });
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => void mcp.close());
  try {
    await mcp.connect(transport);
    await transport.handleRequest(req, res);
  } catch {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[store-ops-mcp] Listening on http://127.0.0.1:${PORT}/mcp`);
});
