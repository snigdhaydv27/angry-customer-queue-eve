import { AsyncLocalStorage } from "node:async_hooks";
export const modelLane = new AsyncLocalStorage<"urgent" | "review" | "routine">();
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";

// Root, subagents and retries share a clock across local Eve workers.
function budget(id: string, lane: number, cooldown = 0, provider = "primary") {
  const rpm = Number(process.env.SUPPORT_MODEL_RPM || 12);
  if (!Number.isInteger(rpm) || rpm < 1 || rpm > 600) throw Error("Invalid SUPPORT_MODEL_RPM");
  const dir = path.resolve(process.env.SUPPORT_DATA_DIR || "data");
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(
    path.join(dir, provider === "primary" ? "model-budget.sqlite" : "model-secondary.sqlite"),
  );
  try {
    db.exec(
      "PRAGMA busy_timeout=5000; BEGIN IMMEDIATE; CREATE TABLE IF NOT EXISTS pace(id INTEGER PRIMARY KEY,next INTEGER,paused INTEGER)",
    );
    const now = Date.now();
    db.exec(
      "CREATE TABLE IF NOT EXISTS model_queue(id TEXT PRIMARY KEY, lane INTEGER, seen INTEGER, entered INTEGER)",
    );
    const remove = db.prepare("DELETE FROM model_queue WHERE id=?");
    if (lane < 0) {
      remove.run(id);
      db.exec("COMMIT");
      return 0;
    }
    const row = db.prepare("SELECT * FROM pace WHERE id=1").get();
    let next = Number(row?.next ?? 0);
    const paused = Math.max(Number(row?.paused ?? 0), cooldown);
    const delay = next - now;
    if (!cooldown && paused > now) throw Error("Model quota cooldown. Human review required.");
    if (!cooldown) {
      // A waiter refreshes its lease while polling. Expire abandoned workers.
      db.prepare("DELETE FROM model_queue WHERE seen < ?").run(now - 10000);
      db.prepare(
        "INSERT INTO model_queue VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET seen=excluded.seen",
      ).run(id, lane, now, now);
      const head = db.prepare("SELECT id FROM model_queue ORDER BY entered + lane*30000,rowid LIMIT 1").get();
      if (head?.id !== id || delay > 0) {
        db.exec("COMMIT");
        return Math.min(1000, Math.max(100, delay));
      }
      remove.run(id);
    }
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

export function providerFetch(provider: "primary" | "secondary"): typeof fetch {
  return async (input, init) => {
    const signal = init?.signal ?? undefined;
    const id = crypto.randomUUID();
    const lane = modelLane.getStore();
    const rank = lane === "urgent" ? 0 : lane === "routine" ? 2 : 1;
    try {
      for (;;) {
        signal?.throwIfAborted();
        const delay = budget(id, rank, 0, provider);
        if (delay <= 0) break;
        await wait(delay, undefined, { signal });
      }
    } catch (error) {
      budget(id, -1, 0, provider);
      throw error;
    }
    const response = await fetch(input, init);
    if (response.status === 429) {
      const seconds = Number(response.headers.get("retry-after"));
      budget(
        id,
        rank,
        Date.now() + (Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 60000),
        provider,
      );
    }
    return response;
  };
}
export const pacedFetch = providerFetch("primary");
