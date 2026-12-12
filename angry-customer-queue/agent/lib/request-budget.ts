import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";

// Root, subagents and retries share a clock across local Eve workers.
function budget(cooldown = 0) {
  const rpm = Number(process.env.SUPPORT_MODEL_RPM || 12);
  if (!Number.isInteger(rpm) || rpm < 1 || rpm > 600) throw Error("Invalid SUPPORT_MODEL_RPM");
  const dir = path.resolve(process.env.SUPPORT_DATA_DIR || "data");
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, "model-budget.sqlite"));
  try {
    db.exec(
      "PRAGMA busy_timeout=5000; BEGIN IMMEDIATE; CREATE TABLE IF NOT EXISTS pace(id INTEGER PRIMARY KEY,next INTEGER,paused INTEGER)",
    );
    const now = Date.now();
    const row = db.prepare("SELECT * FROM pace WHERE id=1").get();
    let next = Number(row?.next ?? 0);
    const paused = Math.max(Number(row?.paused ?? 0), cooldown);
    const delay = next - now;
    if (!cooldown && paused > now) throw Error("Model quota cooldown. Human review required.");
    if (delay <= 0 || cooldown) {
      if (!cooldown) next = now + Math.ceil(60000 / rpm) + 50;
      db.prepare("INSERT OR REPLACE INTO pace VALUES(1,?,?)").run(next, paused);
    }
    db.exec("COMMIT");
    return delay;
  } finally {
    db.close();
  }
}

export const pacedFetch: typeof fetch = async (input, init) => {
  const signal = init?.signal ?? undefined;
  for (;;) {
    signal?.throwIfAborted();
    const delay = budget();
    if (delay <= 0) break;
    await wait(delay + Math.floor(Math.random() * 80), undefined, { signal });
  }
  const response = await fetch(input, init);
  if (response.status === 429) {
    const seconds = Number(response.headers.get("retry-after"));
    budget(Date.now() + Math.max(60000, Number.isFinite(seconds) ? seconds * 1000 : 0));
  }
  return response;
};
