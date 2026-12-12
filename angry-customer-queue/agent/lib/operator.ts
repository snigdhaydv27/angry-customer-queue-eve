import { timingSafeEqual } from "node:crypto";
import { always, type ApprovalConfiguration } from "eve/tools/approval";
import { appendAuditLog, updateStore } from "./store";

export const operator = {
  principalId: "nandini-operations",
  principalType: "user" as const,
  authenticator: "support-control-room",
  attributes: {},
};

export const operatorApproval = {
  request: always(),
  response: ({ response }) =>
    response.principal.principalId.length > 0 && response.principal.authenticator === operator.authenticator
      ? { status: "allowed" }
      : { status: "rejected", reason: "Use the Support Control Room to review this action." },
} satisfies ApprovalConfiguration;

function matches(actual: string, expected: string) {
  const a = Buffer.from(actual),
    b = Buffer.from(expected);
  return b.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

export type Capability = "read" | "intake" | "review" | "finance" | "admin";
export function authorized(request: Request, ip: string | null, capability: Capability) {
  const key = request.headers.get("x-support-operator");
  if (!key && (process.env.SUPPORT_OPERATOR_KEYS || process.env.SUPPORT_OPERATOR_KEY)) return false;
  if (key && process.env.SUPPORT_ADAPTER_KEY && matches(key, process.env.SUPPORT_ADAPTER_KEY))
    return capability === "intake";
  const actor = operatorId(request, ip);
  if (!actor) return false;
  if (!process.env.SUPPORT_OPERATOR_KEYS) return true;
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
  const submitted = request.headers.get("x-support-operator");
  if (
    submitted === null ||
    (submitted && process.env.SUPPORT_ADAPTER_KEY && matches(submitted, process.env.SUPPORT_ADAPTER_KEY))
  )
    return null;
  if (process.env.SUPPORT_OPERATOR_KEYS && !submitted) return null;
  if (process.env.SUPPORT_OPERATOR_KEYS) {
    const keys = JSON.parse(process.env.SUPPORT_OPERATOR_KEYS) as Record<string, string>;
    return Object.keys(keys).find((name) => matches(submitted, keys[name])) ?? null;
  }
  if (process.env.SUPPORT_OPERATOR_KEY) {
    return matches(submitted, process.env.SUPPORT_OPERATOR_KEY.trim())
      ? process.env.SUPPORT_OPERATOR_NAME || "legacy-operator"
      : null;
  }
  if (process.env.SUPPORT_ADAPTER_KEY) return null;
  const host = new URL(request.url).hostname;
  return ["localhost", "127.0.0.1", "[::1]"].includes(host) &&
    (ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1")
    ? process.env.SUPPORT_OPERATOR_NAME || process.env.USERNAME || process.env.USER || "local-operator"
    : null;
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
