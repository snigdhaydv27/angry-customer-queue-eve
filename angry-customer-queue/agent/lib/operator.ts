import { timingSafeEqual } from "node:crypto";
import { always, type ApprovalConfiguration } from "eve/tools/approval";
import { appendAuditLog, loadStore, saveStore } from "./store";

export const operator = {
  principalId: "nandini-operations",
  principalType: "user" as const,
  authenticator: "support-control-room",
  attributes: {},
};

export const operatorApproval = {
  request: always(),
  response: ({ response }) =>
    response.principal.principalId === operator.principalId &&
    response.principal.authenticator === operator.authenticator
      ? { status: "allowed" }
      : { status: "rejected", reason: "Use the Support Control Room to review this action." },
} satisfies ApprovalConfiguration;

export function isOperatorRequest(request: Request, ip: string | null): boolean {
  const submitted = request.headers.get("x-support-operator");
  if (submitted === null) return false;
  const secret = process.env.SUPPORT_OPERATOR_KEY?.trim();
  if (secret) {
    const actual = Buffer.from(submitted);
    const expected = Buffer.from(secret);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }
  const host = new URL(request.url).hostname;
  return ["localhost", "127.0.0.1", "[::1]"].includes(host) &&
    (ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1");
}

export function acknowledgeAlert(alertId: string) {
  const store = loadStore();
  const alert = store.alerts.find((item) => item.alertId === alertId);
  if (!alert) return null;
  if (!alert.acknowledgedAt) {
    alert.acknowledgedAt = new Date().toISOString();
    alert.acknowledgedBy = operator.principalId;
    if (alert.followUpFor) {
      const original = store.alerts.find((item) => item.alertId === alert.followUpFor);
      if (original) {
        original.acknowledgedAt ??= alert.acknowledgedAt;
        original.acknowledgedBy ??= alert.acknowledgedBy;
      }
    }
    saveStore(store);
    appendAuditLog({ event: "alert_acknowledged", alertId, caseId: alert.caseId, by: alert.acknowledgedBy });
  }
  return alert;
}
