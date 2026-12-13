import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";

const require = createRequire(import.meta.url);
const eveManifest = require.resolve("eve/package.json");
const eveCli = resolve(dirname(eveManifest), require(eveManifest).bin.eve);
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

process.env.SUPPORT_DEMO_MODE ||= "1";
process.env.STORE_OPS_KEY ||= crypto.randomUUID();
if (
  !process.env.SUPPORT_OPERATOR_KEYS &&
  !process.env.SUPPORT_OPERATOR_KEY &&
  !process.env.SUPPORT_ADAPTER_KEY &&
  process.env.SUPPORT_DEMO_MODE === "1"
) {
  process.env.SUPPORT_LOCAL_DEMO_TOKEN = crypto.randomUUID();
  process.env.SUPPORT_DATA_DIR = resolve(".eve", "local-demo", crypto.randomUUID());
  console.log("Local demo ready. Open the dashboard directly.");
}
const children = [];
let stopping = false;

function shutdown(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
  }
}

function start(name, args) {
  const child = spawn(process.execPath, args, { stdio: "inherit" });
  children.push(child);
  child.once("error", (error) => {
    console.error(`[dev] ${name}: ${error.message}`);
    shutdown(1);
  });
  child.once("exit", (code) => shutdown(code ?? 1));
}

process.once("SIGINT", () => shutdown(130));
process.once("SIGTERM", () => shutdown(143));

try {
  start("Store Ops MCP", ["mcp-server/server.mjs"]);
  // npm's .cmd shims require a shell on Windows. Run Eve's Node entry point directly.
  start("Eve", [eveCli, "dev", "--host", "127.0.0.1", ...process.argv.slice(2)]);
  console.log("\nQueueGuard AI | Support Control Room (default URL)\nhttp://127.0.0.1:2000/eve/v1/inbound/dashboard\n");
} catch (error) {
  console.error(`[dev] ${error.message}`);
  shutdown(1);
}
