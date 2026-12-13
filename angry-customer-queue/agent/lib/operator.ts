import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { always, type ApprovalConfiguration } from "eve/tools/approval";
import { appendAuditLog, updateStore, readStore, type StoreState } from "./store";

export const operator = {
  principalId: "nandini-operations",
  principalType: "user" as const,
  authenticator: "support-control-room",
  attributes: {},
};

export const operatorApproval = {
  request: always(),
  response: ({ request, response, session }) => {
    const item = readStore((s) => s.approvalRequests)?.find(
      (a) =>
        a.sessionId === session.id &&
        a.interactionId === request.interactionId &&
        a.callId === request.callId &&
        a.tool === request.toolName,
    );
    return item &&
      item.decidedBy === response.principal.principalId &&
      item.decision === response.decision &&
      response.principal.authenticator === operator.authenticator
      ? { status: "allowed" }
      : { status: "rejected", reason: "Use the Support Control Room to review this action." };
  },
} satisfies ApprovalConfiguration;

export function approver(store: StoreState, ctx: import("eve/tools").ToolContext) {
  return store.approvalRequests?.find(
    (a) =>
      a.sessionId === ctx.session.id &&
      a.callId === ctx.callId &&
      a.tool === ctx.toolName &&
      a.decision === "approve",
  )?.decidedBy;
}

function validRequest(request: Request) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  return (
    (!origin || origin === new URL(request.url).origin) &&
    (!site || site === "same-origin" || site === "none") &&
    (request.method === "GET" ||
      request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "application/json")
  );
}

function matches(actual: string, expected: string) {
  const a = Buffer.from(actual),
    b = Buffer.from(expected);
  return b.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

// Only the local demo runner issues this ephemeral token. Never expose configured operator keys.
function localDemoToken(request: Request, ip: string | null) {
  const token = process.env.SUPPORT_LOCAL_DEMO_TOKEN;
  if (
    !token ||
    !/^[a-f0-9-]{36}$/i.test(token) ||
    process.env.SUPPORT_DEMO_MODE !== "1" ||
    process.env.SUPPORT_OPERATOR_KEYS ||
    process.env.SUPPORT_OPERATOR_KEY ||
    process.env.SUPPORT_ADAPTER_KEY
  )
    return null;
  const host = new URL(request.url).hostname;
  if (
    !["127.0.0.1", "localhost", "[::1]"].includes(host) ||
    !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(ip ?? "") ||
    [...request.headers.keys()].some(
      (h) => h === "forwarded" || h.startsWith("x-forwarded-") || h === "x-real-ip",
    )
  )
    return null;
  return token;
}

const demoCookie = "eve_demo";
function sign(token: string, payload: string) {
  return createHmac("sha256", token).update(payload).digest("hex");
}
export function demoSession(request: Request, ip: string | null) {
  const secret = localDemoToken(request, ip);
  if (!secret) return null;
  const value = request.headers
    .get("cookie")
    ?.split(/;\s*/)
    .find((v) => v.startsWith(demoCookie + "="))
    ?.slice(demoCookie.length + 1);
  const [id, expires, signature] = value?.split(".") ?? [];
  if (id && signature && Number(expires) > Date.now() && matches(signature, sign(secret, id + "." + expires)))
    return { actor: "Demo-" + id, cookie: null };
  const payload = randomUUID() + "." + (Date.now() + 3600000);
  return {
    actor: null,
    cookie:
      demoCookie +
      "=" +
      payload +
      "." +
      sign(secret, payload) +
      "; Path=/eve/v1/inbound; HttpOnly; SameSite=Strict; Max-Age=3600",
  };
}

export type Capability = "read" | "intake" | "review" | "finance" | "admin" | "demoControl";
export function authorized(request: Request, ip: string | null, capability: Capability) {
  if (!validRequest(request)) return false;
  const key = request.headers.get("x-support-operator");
  if (!key && (process.env.SUPPORT_OPERATOR_KEYS || process.env.SUPPORT_OPERATOR_KEY)) return false;
  if (key && process.env.SUPPORT_ADAPTER_KEY && matches(key, process.env.SUPPORT_ADAPTER_KEY))
    return capability === "intake";
  const actor = operatorId(request, ip);
  if (!actor) return false;
  if (actor.startsWith("Demo-") && localDemoToken(request, ip))
    return ["read", "intake", "review", "demoControl"].includes(capability);
  if (!process.env.SUPPORT_OPERATOR_KEYS) return capability === "read" || capability === "intake";
  const roles = JSON.parse(process.env.SUPPORT_OPERATOR_ROLES || "{}") as Record<string, string>;
  const role = Object.hasOwn(roles, actor) ? roles[actor] : "agent";
  return (
    role === "admin" ||
    capability === "read" ||
    capability === "intake" ||
    (role === "reviewer" && capability === "review") ||
    (role === "finance" && capability === "finance")
  );
}

export function operatorId(request: Request, ip: string | null): string | null {
  if (!validRequest(request)) return null;
  const submitted = request.headers.get("x-support-operator");
  if (
    submitted === null ||
    (submitted && process.env.SUPPORT_ADAPTER_KEY && matches(submitted, process.env.SUPPORT_ADAPTER_KEY))
  )
    return null;
  if (submitted === "local-demo" && localDemoToken(request, ip))
    return demoSession(request, ip)?.actor ?? null;
  if (process.env.SUPPORT_OPERATOR_KEYS && !submitted) return null;
  if (process.env.SUPPORT_OPERATOR_KEYS) {
    const keys = JSON.parse(process.env.SUPPORT_OPERATOR_KEYS) as Record<string, string>;
    const identities = Object.keys(keys).filter(
      (name) => typeof keys[name] === "string" && matches(submitted, keys[name]),
    );
    return identities.length === 1 ? identities[0] : null;
  }
  if (process.env.SUPPORT_OPERATOR_KEY) {
    return matches(submitted, process.env.SUPPORT_OPERATOR_KEY.trim())
      ? process.env.SUPPORT_OPERATOR_NAME || "legacy-operator"
      : null;
  }
  return null;
}

export const isOperatorRequest = (request: Request, ip: string | null) => Boolean(operatorId(request, ip));

export function acknowledgeAlert(alertId: string, actor: string) {
  return updateStore((store) => {
    const alert = store.alerts.find((item) => item.alertId === alertId);
    if (!alert) return null;
    if (!alert.acknowledgedAt) {
      alert.acknowledgedAt = new Date().toISOString();
      alert.acknowledgedBy = actor;
      const c = store.cases.find((v) => v.caseId === alert.caseId);
      if (
        c &&
        !c.owner &&
        c.status !== "closed" &&
        c.status !== "auto_resolved" &&
        (!alert.incidentId ||
          c.messages.filter((m) => m.incident?.safety || m.incident?.fraud || m.incident?.legal).at(-1)
            ?.id === alert.incidentId)
      ) {
        c.owner = actor;
        c.status = "in_progress";
        (c.history ??= []).push({ at: alert.acknowledgedAt, actor, note: "Claimed alert " + alert.alertId });
      }
      if (alert.followUpFor) {
        const original = store.alerts.find((item) => item.alertId === alert.followUpFor);
        if (original) {
          original.acknowledgedAt ??= alert.acknowledgedAt;
          original.acknowledgedBy ??= alert.acknowledgedBy;
        }
      }

      const originalId = alert.followUpFor ?? alert.alertId;
      for (const follow of store.alerts) {
        if (follow.followUpFor === originalId && !follow.acknowledgedAt) {
          follow.acknowledgedAt = alert.acknowledgedAt;
          follow.acknowledgedBy = actor;
        }
      }
      appendAuditLog({
        event: "alert_acknowledged",
        alertId,
        caseId: alert.caseId,
        by: alert.acknowledgedBy,
      });
    }
    return alert;
  });
}
