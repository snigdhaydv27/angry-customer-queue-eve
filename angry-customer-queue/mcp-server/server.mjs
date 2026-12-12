import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { sendEmail } from "../agent/lib/email-transport.mts";
import { lookupInstagramReach } from "./instagram.mjs";

const PORT = Number(process.env.MCP_PORT || 3100);
const STORE_PATH = path.resolve(process.env.SUPPORT_DATA_DIR || "data", "runtime-store.json");
const teamNames = new Set(["field-safety", "legal-urgent", "fraud-ops", "nandini-triage", "product-digest"]);

function readStore() {
  try {
    if (fs.existsSync(STORE_PATH)) {
      return JSON.parse(fs.readFileSync(STORE_PATH, "utf-8"));
    }
  } catch { throw new Error("Store snapshot unavailable"); }
  return { orders: [], cases: [], alerts: [], outbox: [] };
}

const TOOLS = [
  {
    name: "lookup_instagram_reach",
    description: "Read the follower count of an eligible Instagram professional account, with its evidence source.",
    inputSchema: { type: "object", required: ["handle"], properties: { handle: { type: "string" } } },
  },
  {
    name: "send_internal_escalation",
    description: "Send a case alert to a configured internal team inbox.",
    inputSchema: {
      type: "object", required: ["caseId", "team"],
      properties: { caseId: { type: "string" }, team: { type: "string", enum: [...teamNames] }, followUp: { type: "boolean" } },
    },
  },
  {
    name: "mcp_get_order_and_refund",
    description: "Fetch authoritative ERP order, technician assignment, and refund UTR status by orderId or email.",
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
  const store = readStore();
  if (name === "lookup_instagram_reach") return lookupInstagramReach(args.handle);
  if (name === "send_internal_escalation") {
    const supportCase = store.cases.find((item) => item.caseId === args.caseId);
    if (!supportCase || !teamNames.has(args.team)) return { error: "A known case and internal team are required." };
    const { caseId } = supportCase;
    const priorityTier = args.team === "legal-urgent" && supportCase.legalHold ? "P0_LEGAL" : supportCase.priorityTier;
    const teamKey = args.team.toUpperCase().replaceAll("-", "_");
    const to = process.env[`ALERT_TO_${teamKey}`] || process.env.ALERT_TO_EMAIL || `${args.team}@brand-ops.local`;
    const subject = `[${priorityTier}] ${args.followUp ? "Unacknowledged alert for" : "Review"} ${caseId}`;
    const body = `Open case ${caseId} in the Support Control Room and acknowledge the alert when you take ownership.`;
    const receipt = await sendEmail({ to, subject, body, idempotencyKey: `support/${caseId}/${supportCase.createdAt}/${priorityTier}/${args.team}/${args.followUp ? "follow-up" : "initial"}` });
    return { to, subject, body, receipt };
  }
  if (name === "mcp_get_order_and_refund") {
    const cleanId = args.orderId ? String(args.orderId).replace(/^#/, "").trim() : null;
    const matches = store.orders.filter(
      (o) =>
        args.email &&
        (!cleanId || o.orderId === cleanId) &&
        (!args.email || o.customerEmail.toLowerCase() === String(args.email).trim().toLowerCase())
    );
    return matches.length === 1 ? matches[0] : { found:false, message:"No unique order found. Confirm the order number." };
  }
  if (name === "mcp_list_prioritized_queue") {
    return [...store.cases].sort((a, b) => a.tierRank - b.tierRank ||
      Number(b.priorityTier === "P1_FRAUD") - Number(a.priorityTier === "P1_FRAUD") ||
      b.subScore - a.subScore || a.createdAt.localeCompare(b.createdAt));
  }
  if (name === "mcp_list_defect_spikes") {
    const cutoff = Date.now() - 24 * 3600_000;
    const counts = {};
    for (const c of store.cases) {
      if (new Date(c.updatedAt).getTime() < cutoff) continue;
      if (!c.productCategory || !c.defectSymptom) continue;
      const key = `${c.productCategory}::${c.defectSymptom}`;
      counts[key] = (counts[key] || 0) + 1;
    }
    return Object.entries(counts)
      .filter(([, count]) => count >= 3)
      .map(([k, count]) => ({ key: k, count }));
  }
  return { error: `Unknown MCP tool: ${name}` };
}

const server = http.createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, service: "store-ops-mcp" }));
    return;
  }

  if (req.url !== "/mcp" || req.method !== "POST") {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "POST /mcp expected" }));
    return;
  }

  let raw = "";
  req.on("data", (chunk) => (raw += chunk));
  req.on("end", async () => {
    try {
      const rpc = JSON.parse(raw || "{}");
      const id = rpc.id ?? null;

      if (rpc.method === "initialize") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id,
            result: {
              protocolVersion: "2025-03-26",
              capabilities: { tools: {} },
              serverInfo: { name: "store-ops-mcp", version: "1.0.0" },
            },
          })
        );
        return;
      }

      if (rpc.method === "notifications/initialized") {
        res.writeHead(202);
        res.end();
        return;
      }

      if (rpc.method === "tools/list") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id, result: { tools: TOOLS } }));
        return;
      }

      if (rpc.method === "tools/call") {
        const output = await executeTool(rpc.params?.name, rpc.params?.arguments);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
            },
          })
        );
        return;
      }

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: `Method not found: ${rpc.method}` },
        })
      );
    } catch (err) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: String(err) } }));
    }
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[store-ops-mcp] Listening on http://127.0.0.1:${PORT}/mcp`);
});
