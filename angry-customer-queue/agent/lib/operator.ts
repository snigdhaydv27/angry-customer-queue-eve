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

export function operatorId(request: Request, ip: string | null): string | null {
  const submitted = request.headers.get("x-support-operator");
  if (submitted === null) return null;
  if (process.env.SUPPORT_OPERATOR_KEYS) {
    const keys = JSON.parse(process.env.SUPPORT_OPERATOR_KEYS) as Record<string, string>;
    return Object.keys(keys).find((name) => matches(submitted, keys[name])) ?? null;
  }
  if (process.env.SUPPORT_OPERATOR_KEY) {
    return matches(submitted, process.env.SUPPORT_OPERATOR_KEY.trim())
      ? process.env.SUPPORT_OPERATOR_NAME || "legacy-operator"
      : null;
  }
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
      if (alert.followUpFor) {
        const original = store.alerts.find((item) => item.alertId === alert.followUpFor);
        if (original) {
          original.acknowledgedAt ??= alert.acknowledgedAt;
          original.acknowledgedBy ??= alert.acknowledgedBy;
        }
      }

      appendAuditLog({ event: "alert_acknowledged", alertId, caseId: alert.caseId, by: alert.acknowledgedBy });
    }
    return alert;
  });
}
