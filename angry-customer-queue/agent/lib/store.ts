import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

export type ChannelType = "email" | "webchat" | "instagram" | "x";
export type PriorityTier = "P0_SAFETY" | "P0_LEGAL" | "P1_FRAUD" | "P1_PR_VIRAL" | "P2_CONFLICT" | "P2_STANDARD" | "P3_SIMPLE_FIX";

export interface OrderRecord {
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
  followers?: number;
  likes?: number;
  attachmentName?: string;
  orderIdHint?: string;
  text: string;
  receivedAt: string;
  intent?: string;
  eventKey?: string;
  fingerprint?: string;
  verification?: { status: TriageTrace["recordVerification"]; summary: string; orderId?: string };

  classified?: boolean;
  sessionId?: string;
  customerReply?: string;
  deliveredAt?: string;
  safetyAttemptAt?: string;
  safetyReceipt?: string;
  intakeStatus?: string;
}

export interface PendingAction {
  actionId: string;
  caseId: string;
  caseVersion: number;
  type: "public_reply" | "customer_email" | "refund_or_cancel";
  channel: ChannelType;
  target: string;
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
  identityLinkStatus: "NEW_CASE" | "AUTO_MERGED" | "SOFT_LINK_SUGGESTED";
  possibleRelatedCases: string[];
  guardrailsApplied: string[];
  reasoningSummary: string;
  suspectedQueueGaming: boolean;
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
  legalHold: boolean;
  status: "open" | "awaiting_hitl" | "escalated_urgent" | "auto_resolved" | "closed";
  createdAt: string;
  updatedAt: string;
  messages: CaseMessage[];
  trace: TriageTrace;
}

export interface TeamAlert {
  alertId: string;
  caseId: string | null;
  targetChannel: "#field-safety" | "#legal-urgent" | "#fraud-ops" | "#nandini-triage" | "#product-digest";
  priorityTier: PriorityTier | "SCHEDULE_DIGEST";
  title: string;
  body: string;
  createdAt: string;
  deliveredToSlack: boolean;
  deliveredToEmail: boolean;
  emailId?: string | null;
  dedupeKey?: string;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
  followUpFor?: string;
  lastAttemptAt?: string;
}

export type EmailStatus = "demo_outbox" | "provider_accepted" | "delivered" | "failed";

export interface ApprovalRequest {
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

const DATA_DIR = path.resolve(process.env.SUPPORT_DATA_DIR || "data");
const STORE_PATH = path.join(DATA_DIR, "runtime-store.json");
const AUDIT_PATH = path.join(DATA_DIR, "audit.jsonl");
const retryDelay = new Int32Array(new SharedArrayBuffer(4));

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

// The JSON snapshot remains readable by MCP. SQLite serializes all writers
// across processes and releases the lock automatically if a worker exits.
function withWriterLock<T>(operation: () => T): T {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(path.join(DATA_DIR, "writer.sqlite"));
  try {
    db.exec("PRAGMA busy_timeout=10000; BEGIN IMMEDIATE");
    return operation();
  } finally {
    db.close();
  }
}

export function updateStore<T>(operation: (state: StoreState) => T): T {
  return withWriterLock(() => {
    const state = readSnapshot();
    const result = operation(state);
    writeSnapshot(state);
    return result;
  });
}

export function loadStore(): StoreState {
  if (fs.existsSync(STORE_PATH)) return readSnapshot();
  return updateStore(state => state);
}

function readSnapshot(): StoreState {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(STORE_PATH)) {
    return createInitialSeedState();
  }
  return JSON.parse(retryFileAccess(() => fs.readFileSync(STORE_PATH, "utf-8"))) as StoreState;
}

function retryFileAccess<T>(operation: () => T): T {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return operation();
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (attempt >= 7 || (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES")) throw error;
      // A Windows reader or sync client can briefly prevent an atomic replacement.
      Atomics.wait(retryDelay, 0, 0, 15 * (attempt + 1));
    }
  }
}

function writeSnapshot(state: StoreState): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${STORE_PATH}.${randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), "utf-8");
  try {
    retryFileAccess(() => fs.renameSync(tmpPath, STORE_PATH));
  } catch (error) {
    try { fs.unlinkSync(tmpPath); } catch { /* Preserve the original failure. */ }
    throw error;
  }
}

export function resetStore(): StoreState {
  const fresh = createInitialSeedState();
  withWriterLock(() => writeSnapshot(fresh));
  return fresh;
}

export function appendAuditLog(entry: Record<string, unknown>): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const line = JSON.stringify({ ts: new Date().toISOString(), ...entry });
    fs.appendFileSync(AUDIT_PATH, line + "\n", "utf-8");
  } catch {
    // Non-fatal audit failure
  }
}

export function sortCasesByPriority(cases: SupportCase[]): SupportCase[] {
  return [...cases].sort((a, b) => {
    if (a.tierRank !== b.tierRank) return a.tierRank - b.tierRank;
    if ((a.priorityTier === "P1_FRAUD") !== (b.priorityTier === "P1_FRAUD")) {
      return a.priorityTier === "P1_FRAUD" ? -1 : 1;
    }
    if (a.subScore !== b.subScore) return b.subScore - a.subScore;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });
}

export function detectProductSpikes(cases: SupportCase[], windowHours = 24, threshold = 3) {
  const cutoff = Date.now() - windowHours * 3600_000;
  const counts = new Map<string, { productCategory: string; defectSymptom: string; caseIds: string[] }>();

  for (const c of cases) {
    if (new Date(c.updatedAt).getTime() < cutoff) continue;
    if (!c.productCategory || !c.defectSymptom) continue;
    const key = `${c.productCategory}::${c.defectSymptom}`;
    const existing = counts.get(key) ?? {
      productCategory: c.productCategory,
      defectSymptom: c.defectSymptom,
      caseIds: [],
    };
    existing.caseIds.push(c.caseId);
    counts.set(key, existing);
  }

  return Array.from(counts.values())
    .filter((entry) => entry.caseIds.length >= threshold)
    .map((entry) => ({
      ...entry,
      count: entry.caseIds.length,
    }));
}
