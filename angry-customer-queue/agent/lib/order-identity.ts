import type { OrderRecord } from "./store";

export const mismatchSummary = "Order identity mismatch. Verify the buyer privately before discussing the order.";
export const missingIdentity = "A private customer email is required to check order ownership.";
export const unknownOrder = "No unique order found. Confirm the order ID privately.";

export function namesConflict(a?: string, b?: string) {
  const normalize = (value?: string) => value?.trim().toLowerCase().replace(/\s+/g, " ");
  const left = normalize(a), right = normalize(b);
  return !!left && !!right && left !== "unknown customer" && right !== "unknown customer" && left !== right;
}

export function matchesBuyer(order: OrderRecord, email?: string, name?: string) {
  return !!email && order.customerEmail.trim().toLowerCase() === email.trim().toLowerCase()
    && !namesConflict(order.customerName, name);
}
