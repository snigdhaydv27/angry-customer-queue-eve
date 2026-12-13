import { AsyncLocalStorage } from "node:async_hooks";
// A public preview only operates on the per-request fictional store.
export const previewStore = new AsyncLocalStorage<StoreState>();
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type ChannelType = "email" | "webchat" | "instagram" | "x";
export type PriorityTier =
  | "P0_SAFETY"
  | "P0_LEGAL"
  | "P1_REVIEW"
  | "P1_FRAUD"
  | "P1_PR_VIRAL"
  | "P2_CONFLICT"
  | "P2_STANDARD"
  | "P3_SIMPLE_FIX";

export interface OrderRecord {
  recordVersion?: number;
  orderId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  productName: string;
  productCategory: string;
  amountInr: number;
  orderDate: string;
  status: "processing" | "shipped" | "delayed" | "delivered" | "cancelled";
  deliveryEta: string | null;
  technicianAssigned?: string | null;
  refund?: {
    status: "none" | "initiated" | "processed" | "failed";
    amountInr: number;
    processedDate: string | null;
    utr: string | null;
    method: string | null;
    note: string;
  };
}

export interface CaseMessage {
  id: string;
  channel: ChannelType;
  audience: "public" | "private";
  senderName: string;
  senderHandle?: string;
  senderEmail?: string;
  trustedMetrics?: boolean;
  followers?: number;
  likes?: number;
  attachmentName?: string;
  orderIdHint?: string;
  autoMergeReason?: string;
  text: string;
  receivedAt: string;
  intent?: string;
  eventKey?: string;
  sourceId?: string;
  fingerprint?: string;
  verification?: {
    status: TriageTrace["recordVerification"];
    summary: string;
    recordVersion?: number;
    orderId?: string;
  };

  occurredAt?: string;
  threadId?: string;
  incident?: { safety?: boolean; legal?: boolean; fraud?: boolean };
  handoffAt?: string;
  defect?: { product: string; symptom: string };
  classified?: boolean;
  sessionId?: string;
  customerReply?: string;
  deliveredAt?: string;
  safetyDraft?: string;
  safetyAttemptAt?: string;
  safetyReceipt?: string;
  intakeStatus?: string;
}

export interface PendingAction {
  orderId?: string;
  financialKind?: string;
  recordVersion?: number;
  actionType?: string;
  external?: { state: "ready" | "claimed" | "completed" | "failed"; reference?: string; at?: string };
  actionId: string;
  caseId: string;
  caseVersion: number;
  type: "public_reply" | "customer_email" | "refund_or_cancel";
  channel: ChannelType;
  target: string;
  sourceId?: string;
  draftContent: string;
  amountInr?: number;
  status: "pending_approval" | "approved" | "denied" | "superseded";
  createdAt: string;
  decidedBy?: string;
  decidedAt?: string;
  staleReason?: string;
}

export interface TriageTrace {
  languageDetected: string;
  tone: string;
  toneVsRiskOverride: string | null;
  recordVerification: "VERIFIED_MATCH" | "CONFLICT_DETECTED" | "NOT_FOUND" | "UNAVAILABLE";
  recordSummary: string;
  identityLinkStatus: "NEW_CASE" | "AUTO_MERGED" | "FORCE_MERGED" | "SOFT_LINK_SUGGESTED";
  possibleRelatedCases: string[];
  guardrailsApplied: string[];
  reasoningSummary: string;
  suspectedQueueGaming: boolean;
  socialReach?: InstagramReach;
  instagramReach?: InstagramReach;
}

export interface InstagramReach {
  status: "verified" | "demo" | "unknown";
  source: string;
  followers: number | null;
  checkedAt: string;
  reason?: string;
}

export interface SupportCase {
  caseId: string;
  version: number;
  customerName: string;
  customerEmail: string | null;
  customerHandles: string[];
  orderId: string | null;
  productCategory: string | null;
  defectSymptom: string | null;
  activeIntent: string;
  priorityTier: PriorityTier;
  tierRank: number; // 0 = highest
  subScore: number; // higher = more urgent within tier
  orderingConflict?: boolean;
  legalHold: boolean;
  owner?: string;
  resolution?: string;
  history?: { at: string; actor: string; note: string }[];
  status: "in_progress" | "open" | "awaiting_hitl" | "escalated_urgent" | "auto_resolved" | "closed";
  createdAt: string;
  updatedAt: string;
  messages: CaseMessage[];
  trace: TriageTrace;
}

export interface TeamAlert {
  alertId: string;
  caseId: string | null;
  targetChannel:
    | "#field-safety"
    | "#legal-urgent"
    | "#fraud-ops"
    | "#nandini-triage"
    | "#product-digest"
    | "#duty-manager";
  priorityTier: PriorityTier | "SCHEDULE_DIGEST";
  title: string;
  body: string;
  createdAt: string;
  deliveredToSlack: boolean;
  deliveredToEmail: boolean;
  emailId?: string | null;
  incidentId?: string;
  dedupeKey?: string;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
  followUpFor?: string;
  attempts?: number;
  sweepKeys?: string[];
  lastAttemptAt?: string;
}

export type EmailStatus = "demo_outbox" | "provider_accepted" | "delivered" | "failed";

export interface ApprovalRequest {
  draftVersion?: number;
  reservedAt?: number;
  callId?: string;
  decision?: "approve" | "deny";
  decidedBy?: string;
  interactionId: string;
  sessionId: string;
  address: string;
  caseId: string;
  caseVersion: number;
  tool: string;
  review: Record<string, unknown>;
  outcome?: string;
}

export interface OutboxEmail {
  emailId: string;
  to: string;
  subject: string;
  body: string;
  category: "team_alert" | "customer_reply" | "daily_digest";
  deliveryMode: "resend" | "smtp" | "local_outbox";
  status?: EmailStatus;
  providerMessageId?: string;
  caseVersion?: number;
  messageId?: string;
  error?: string;
  createdAt: string;
  caseId?: string | null;
}

export interface StoreState {
  orders: OrderRecord[];
  cases: SupportCase[];
  pendingActions: PendingAction[];
  alerts: TeamAlert[];
  outbox: OutboxEmail[];
  approvalRequests?: ApprovalRequest[];
}

const live = process.env.SUPPORT_DEMO_MODE === "0";
const DATA_DIR = path.resolve(process.env.SUPPORT_DATA_DIR || "data", live ? "live" : ".");
const STORE_PATH = path.join(DATA_DIR, "runtime-store.json");
const AUDIT_PATH = path.join(DATA_DIR, "audit.jsonl");

export function createInitialSeedState(): StoreState {
  const now = Date.now();
  const minsAgo = (m: number) => new Date(now - m * 60_000).toISOString();

  return {
    orders: [
      {
        orderId: "88213",
        customerName: "Arun Prakash",
        customerEmail: "arun.prakash@example.com",
        customerPhone: "+91-98401-11223",
        productName: "AeroCool 1.5T Inverter Split AC",
        productCategory: "ac",
        amountInr: 36990,
        orderDate: "2026-12-01",
        status: "delayed",
        deliveryEta: "2026-12-13 (Hub congestion in Chennai Ambattur)",
        refund: {
          status: "none",
          amountInr: 0,
          processedDate: null,
          utr: null,
          method: null,
          note: "Order currently in transit hub; cancellation requires dispatch intercept & human approval.",
        },
      },
      {
        orderId: "87904",
        customerName: "Mohit Jain",
        customerEmail: "mohit.jain@example.com",
        customerPhone: "+91-98202-44556",
        productName: "PowerGrind 750W Mixer Grinder",
        productCategory: "mixer",
        amountInr: 2499,
        orderDate: "2026-12-01",
        status: "cancelled",
        deliveryEta: null,
        refund: {
          status: "processed",
          amountInr: 2499,
          processedDate: "2026-12-05",
          utr: "UTR634092817452",
          method: "UPI / Razorpay Gateway",
          note: "Gateway marked settled on Dec 5. If customer still has not received funds after 5+ business days, bank trace/ARN verification is needed.",
        },
      },
      {
        orderId: "88450",
        customerName: "Lakshmi R.",
        customerEmail: "lakshmi.r@example.com",
        customerPhone: "+91-94441-99887",
        productName: "ThermoSafe 15L Storage Geyser (Batch TS-26B)",
        productCategory: "geyser",
        amountInr: 8999,
        orderDate: "2026-12-08",
        status: "delivered",
        deliveryEta: null,
        technicianAssigned: "TECH-CHN-108 (Karthik M.)",
      },
      {
        orderId: "88112",
        customerName: "Samir Verma",
        customerEmail: "samir.verma@example.com",
        customerPhone: "+91-98111-77665",
        productName: "AeroCool 1.5T Inverter Split AC",
        productCategory: "ac",
        amountInr: 36990,
        orderDate: "2026-12-04",
        status: "delivered",
        deliveryEta: null,
        technicianAssigned: "TECH-CHN-214 (Ramesh K. — Partner Field Crew)",
      },
      {
        orderId: "87510",
        customerName: "Sunita Devi",
        customerEmail: "sunita.devi@example.com",
        customerPhone: "+91-97100-33221",
        productName: "AeroCool 1.5T Inverter Split AC",
        productCategory: "ac",
        amountInr: 36990,
        orderDate: "2026-11-18",
        status: "delivered",
        deliveryEta: null,
      },
      {
        orderId: "86990",
        customerName: "Rajesh Menon",
        customerEmail: "rajesh.menon@example.com",
        customerPhone: "+91-98400-55110",
        productName: "SpinPro 7kg Front-Load Washing Machine",
        productCategory: "washing_machine",
        amountInr: 28499,
        orderDate: "2026-10-12",
        status: "delivered",
        deliveryEta: null,
      },
    ],
    cases: [
      // Pre-seed two earlier emails from Arun Prakash so when his 3rd & 4th arrive,
      // the reviewer immediately sees multi-message consolidation & wait-time tracking.
      {
        caseId: "CASE-1001",
        version: 2,
        customerName: "Arun Prakash",
        customerEmail: "arun.prakash@example.com",
        customerHandles: [],
        orderId: "88213",
        productCategory: "ac",
        defectSymptom: "delivery_delay",
        activeIntent: "status_update",
        priorityTier: "P2_STANDARD",
        tierRank: 2,
        subScore: 45,
        legalHold: false,
        status: "open",
        createdAt: minsAgo(240),
        updatedAt: minsAgo(90),
        messages: [
          {
            id: "MSG-SEED-1",
            channel: "email",
            audience: "private",
            senderName: "Arun Prakash",
            senderEmail: "arun.prakash@example.com",
            text: "Hi team, checking on Order #88213 delivery date.",
            receivedAt: minsAgo(240),
            intent: "status_update",
          },
          {
            id: "MSG-SEED-2",
            channel: "email",
            audience: "private",
            senderName: "Arun Prakash",
            senderEmail: "arun.prakash@example.com",
            text: "Following up again on Order #88213. Any dispatch update?",
            receivedAt: minsAgo(90),
            intent: "status_update",
          },
        ],
        trace: {
          languageDetected: "en",
          tone: "calm",
          toneVsRiskOverride: null,
          recordVerification: "VERIFIED_MATCH",
          recordSummary: "Order #88213 delayed at Chennai Ambattur hub.",
          identityLinkStatus: "AUTO_MERGED",
          possibleRelatedCases: [],
          guardrailsApplied: ["REPEAT_FOLLOWUP_TRACKED"],
          reasoningSummary: "Second polite follow-up on delayed AC order #88213.",
          suspectedQueueGaming: false,
        },
      },
    ],
    pendingActions: [],
    alerts: [],
    outbox: [],
  };
}

// One record per row. A transaction reads only collections it uses and writes
// only changed records. Preserve legacy snapshots as a one-time migration source.
const keys = {
  cases: "caseId",
  orders: "orderId",
  pendingActions: "actionId",
  alerts: "alertId",
  outbox: "emailId",
  approvalRequests: "interactionId",
} as const;
type Collection = keyof typeof keys;
function transaction<T>(write: boolean, fn: (db: DatabaseSync) => T): T {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(path.join(DATA_DIR, "support.sqlite"));
  try {
    db.exec("PRAGMA busy_timeout=10000");
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name='records'").get()) {
      db.exec("BEGIN IMMEDIATE");
      if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name='records'").get()) {
        db.exec("CREATE TABLE records (collection TEXT, id TEXT, body TEXT, PRIMARY KEY(collection,id))");
        insertState(
          db,
          live
            ? { orders: [], cases: [], alerts: [], outbox: [], pendingActions: [] }
            : fs.existsSync(STORE_PATH)
              ? JSON.parse(fs.readFileSync(STORE_PATH, "utf8"))
              : createInitialSeedState(),
        );
      }
      db.exec("COMMIT");
    }
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name='case_keys'").get()) {
      db.exec("BEGIN IMMEDIATE");
      if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name='case_keys'").get()) {
        db.exec(
          "CREATE TABLE case_keys (id TEXT, token TEXT, PRIMARY KEY(id,token)); CREATE INDEX by_token ON case_keys(token,id); CREATE TABLE case_counter(n INTEGER); INSERT INTO case_counter VALUES(1000)",
        );
        for (const row of db.prepare("SELECT body FROM records WHERE collection='cases'").all())
          indexCase(db, JSON.parse(String(row.body)));
      }
      db.exec("COMMIT");
    }
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name='change_log'").get()) {
      db.exec(
        "CREATE TABLE IF NOT EXISTS change_log(seq INTEGER PRIMARY KEY AUTOINCREMENT, collection TEXT, id TEXT, digest TEXT, previous TEXT, at TEXT); CREATE INDEX IF NOT EXISTS recent_changes ON change_log(collection,seq)",
      );
    }
    db.exec(write ? "BEGIN IMMEDIATE" : "BEGIN");
    const result = fn(db);
    db.exec("COMMIT");
    return result;
  } finally {
    db.close();
  }
}
function insertState(db: DatabaseSync, state: StoreState) {
  const insert = db.prepare("INSERT INTO records VALUES(?,?,?)");
  for (const k of Object.keys(keys) as Collection[]) {
    for (const item of [...(state[k] ?? [])].reverse())
      insert.run(k, identity(k, item), JSON.stringify(item));
  }
}
function identity(k: Collection, item: object) {
  const id = Reflect.get(item, keys[k]);
  if (typeof id !== "string") throw new Error("Missing ID in " + k);
  return id;
}
// Index event IDs even on closed cases for idempotency. Only active identities
// are eligible for linking. Maintain the index in the same transaction as the row.
function indexCase(db: DatabaseSync, c: SupportCase) {
  db.prepare("DELETE FROM case_keys WHERE id=?").run(c.caseId);
  const insert = db.prepare("INSERT OR IGNORE INTO case_keys VALUES(?,?)");
  const number = Number(c.caseId.slice(5));
  if (Number.isSafeInteger(number)) db.prepare("UPDATE case_counter SET n=max(n,?)").run(number);
  if (isActive(c)) {
    insert.run(c.caseId, "active");
    if (c.customerEmail) insert.run(c.caseId, "email:" + c.customerEmail.trim().toLowerCase());
  }
  for (const m of c.messages) {
    if (isActive(c) && m.channel === "webchat" && m.threadId) insert.run(c.caseId, "thread:" + m.threadId);
    if (m.eventKey) insert.run(c.caseId, "event:" + m.eventKey);
    if (isActive(c) && m.senderHandle)
      insert.run(c.caseId, m.channel + ":" + m.senderHandle.toLowerCase().replace(/^@/, ""));
  }
}

type Scope = { tokens?: string[]; caseId?: string; recentOrActive?: boolean };
function snapshot(db: DatabaseSync, scope?: Scope) {
  const original = new Map<Collection, Map<string, string>>();
  const state = {} as StoreState;
  for (const k of Object.keys(keys) as Collection[]) {
    let list: object[] | undefined;
    const read = () => {
      if (!list) {
        const rows =
          k === "cases" && scope?.recentOrActive
            ? db
                .prepare(
                  "SELECT id,body FROM records WHERE collection='cases' AND (json_extract(body,'$.updatedAt')>=? OR id IN (SELECT id FROM case_keys WHERE token='active')) ORDER BY rowid DESC",
                )
                .all(new Date(Date.now() - 25 * 3600000).toISOString())
            : k === "cases" && scope?.tokens
              ? db
                  .prepare(
                    "SELECT id,body FROM records WHERE collection='cases' AND id IN (SELECT id FROM case_keys WHERE token IN (SELECT value FROM json_each(?))) ORDER BY rowid DESC",
                  )
                  .all(JSON.stringify(scope.tokens))
              : k === "cases" && scope?.caseId
                ? db
                    .prepare("SELECT id,body FROM records WHERE collection='cases' AND id=?")
                    .all(scope.caseId)
                : db.prepare("SELECT id,body FROM records WHERE collection=? ORDER BY rowid DESC").all(k);
        original.set(k, new Map(rows.map((r) => [String(r.id), String(r.body)])));
        list = rows.map((r) => JSON.parse(String(r.body)));
      }
      return list;
    };
    Object.defineProperty(state, k, {
      enumerable: true,
      get: read,
      set(value) {
        read();
        list = value;
      },
    });
  }
  return { state, original };
}
export function updateStore<T>(
  operation: (state: StoreState, nextCaseId: () => string) => T,
  scope?: Scope,
): T {
  const preview=previewStore.getStore();
  if(preview)return operation(preview,()=>"CASE-"+(1001+preview.cases.length));
  return transaction(true, (db) => {
    const { state, original } = snapshot(db, scope);
    const result = operation(
      state,
      () => "CASE-" + db.prepare("UPDATE case_counter SET n=n+1 RETURNING n").get()!.n,
    );
    // Append a linked change receipt in the same transaction as every mutation.
    const log = db.prepare("INSERT INTO change_log(collection,id,digest,previous,at) VALUES(?,?,?,?,?)");
    let previous = String(
      db.prepare("SELECT digest FROM change_log ORDER BY seq DESC LIMIT 1").get()?.digest ?? "",
    );
    const record = (collection: string, id: string, body: string) => {
      const at = new Date().toISOString();
      const digest = createHash("sha256")
        .update(JSON.stringify([previous, collection, id, at, body]))
        .digest("hex");
      log.run(collection, id, digest, previous, at);
      previous = digest;
    };
    const save = db.prepare(
      "INSERT INTO records VALUES(?,?,?) ON CONFLICT(collection,id) DO UPDATE SET body=excluded.body",
    );
    for (const [k, before] of original) {
      const seen = new Set<string>();
      for (const item of [...(state[k] ?? [])].reverse()) {
        const id = identity(k, item);
        if (seen.has(id)) throw new Error("Duplicate record in " + k);
        seen.add(id);
        const body = JSON.stringify(item);
        if (before.get(id) !== body) {
          save.run(k, id, body);
          record(k, id, body);
          if (k === "cases") indexCase(db, item as SupportCase);
        }
        before.delete(id);
      }
      for (const id of before.keys()) {
        db.prepare("DELETE FROM records WHERE collection=? AND id=?").run(k, id);
        record(k, id, "deleted");
        if (k === "cases") db.prepare("DELETE FROM case_keys WHERE id=?").run(id);
      }
    }
    return result;
  });
}
export function readStore<T>(read: (state: StoreState) => T, scope?: Scope): T {
  const preview=previewStore.getStore();
  if(preview)return read(preview);
  return transaction(false, (db) => read(snapshot(db, scope).state));
}
export function loadStore(): StoreState {
  return transaction(false, (db) => ({ ...snapshot(db).state }));
}
export function resetStore(): StoreState {
  return transaction(true, (db) => {
    if (live) throw new Error("Demo reset is disabled in live mode");
    const fresh = createInitialSeedState();
    db.exec("DELETE FROM records; DELETE FROM case_keys; UPDATE case_counter SET n=1000");
    insertState(db, fresh);
    db.prepare(
      "INSERT INTO change_log(collection,id,digest,previous,at) VALUES('reset','*',?,(SELECT digest FROM change_log ORDER BY seq DESC LIMIT 1),?)",
    ).run(crypto.randomUUID(), new Date().toISOString());
    for (const c of fresh.cases) indexCase(db, c);
    return fresh;
  });
}
export function isActive(c: SupportCase) {
  return c.status !== "closed" && c.status !== "auto_resolved";
}

export function appendAuditLog(entry: Record<string, unknown>): void {
  if(previewStore.getStore())return;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const line = JSON.stringify({ ts: new Date().toISOString(), ...entry });
    fs.appendFileSync(AUDIT_PATH, line + "\n", "utf-8");
  } catch (error) {
    console.error("Audit export failed. Check data directory permissions and disk space.", error);
  }
}

export function sortCasesByPriority(cases: SupportCase[]): SupportCase[] {
  return [...cases].sort((a, b) => {
    if (isActive(a) !== isActive(b)) return isActive(a) ? -1 : 1;
    if (a.tierRank !== b.tierRank) return a.tierRank - b.tierRank;
    if ((a.priorityTier === "P1_FRAUD") !== (b.priorityTier === "P1_FRAUD")) {
      return a.priorityTier === "P1_FRAUD" ? -1 : 1;
    }
    if (a.subScore !== b.subScore) return b.subScore - a.subScore;
    if (Boolean(a.owner) !== Boolean(b.owner)) return a.owner ? 1 : -1;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });
}

export function detectProductSpikes(cases: SupportCase[], windowHours = 24, threshold = 3) {
  const cutoff = Date.now() - windowHours * 3600_000;
  const counts = new Map<string, { productCategory: string; defectSymptom: string; caseIds: string[] }>();

  for (const c of cases) {
    for (const m of c.messages) {
      if (!m.defect || Date.parse(m.occurredAt ?? m.receivedAt) < cutoff) continue;
      const { product, symptom } = m.defect;
      const key = JSON.stringify([product, symptom]);
      const entry = counts.get(key) ?? {
        productCategory: product,
        defectSymptom: symptom,
        caseIds: [] as string[],
      };
      if (!entry.caseIds.includes(c.caseId)) entry.caseIds.push(c.caseId);
      counts.set(key, entry);
    }
  }
  return Array.from(counts.values())
    .filter((entry) => entry.caseIds.length >= threshold)
    .map((entry) => ({
      ...entry,
      count: entry.caseIds.length,
    }));
}

// A revision and its rows are read in the same SQLite snapshot. The poller
// downloads changed cases only. Closed history is requested separately.
export function dashboardChanges(since: number, historyLimit: number) {
  return transaction(false, (db) => {
    const revision = Number(db.prepare("SELECT coalesce(max(seq),0) as rev FROM change_log").get()!.rev);
    if (since === revision) return null;
    const reset =
      since < 0 ||
      since > revision ||
      !!db.prepare("SELECT 1 FROM change_log WHERE collection='reset' AND seq>? LIMIT 1").get(since);
    const changed = reset
      ? []
      : db.prepare("SELECT DISTINCT collection,id FROM change_log WHERE seq>?").all(since);
    const touched = (k: string) => reset || changed.some((row) => row.collection === k);
    const recent = (k: string, keepOpen: string) => {
      if (!touched(k)) return undefined;
      return db
        .prepare(
          "SELECT body FROM records WHERE collection=? AND (" +
            keepOpen +
            " OR rowid IN (SELECT rowid FROM records WHERE collection=? ORDER BY rowid DESC LIMIT 100)) ORDER BY rowid DESC",
        )
        .all(k, k)
        .map((r) => JSON.parse(String(r.body)));
    };
    const alerts = recent("alerts", "json_extract(body,'$.acknowledgedAt') IS NULL");
    const outbox = recent("outbox", "json_extract(body,'$.status')='provider_accepted'");
    const approvals = recent("approvalRequests", "json_extract(body,'$.outcome') IS NULL")?.map(
      ({ address: _private, ...rest }) => rest,
    );
    const changes = changed.filter((r) => r.collection === "cases").map((r) => String(r.id));
    const cases: SupportCase[] = reset
      ? db
          .prepare(
            "SELECT body FROM records WHERE collection='cases' AND id IN (SELECT id FROM case_keys WHERE token='active')",
          )
          .all()
          .map((r) => JSON.parse(String(r.body)))
      : db
          .prepare(
            "SELECT body FROM records WHERE collection='cases' AND id IN (SELECT value FROM json_each(?))",
          )
          .all(JSON.stringify(changes))
          .map((r) => JSON.parse(String(r.body)));
    if (reset && historyLimit) {
      const history = db
        .prepare(
          "SELECT body FROM records WHERE collection='cases' AND id NOT IN (SELECT id FROM case_keys WHERE token='active') ORDER BY rowid DESC LIMIT ?",
        )
        .all(historyLimit);
      cases.push(...history.map((r) => JSON.parse(String(r.body))));
    }
    const archived =
      Number(db.prepare("SELECT count(*) AS n FROM records WHERE collection='cases'").get()!.n) -
      Number(db.prepare("SELECT count(*) AS n FROM case_keys WHERE token='active'").get()!.n);
    const spikes = touched("cases")
      ? detectProductSpikes(
          db
            .prepare(
              "SELECT body FROM records WHERE collection='cases' AND json_extract(body,'$.updatedAt')>=?",
            )
            .all(new Date(Date.now() - 25 * 3600000).toISOString())
            .map((r) => JSON.parse(String(r.body))),
        )
      : undefined;
    return { revision, reset, cases, changes, archived, alerts, outbox, approvals, spikes };
  });
}
