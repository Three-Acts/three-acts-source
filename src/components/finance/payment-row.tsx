import { orderTotal, paymentState, type RecoveryAttempt } from "../../cms/payment-recovery";
import type { LeadingRow } from "../workspace";
import { PaymentBadge } from "./payment-details";

export const NOT_PLACED = "Not placed yet";

/** A payment without an order, as a row above the orders. */
export function paymentRow(attempt: RecoveryAttempt): LeadingRow {
  return {
    id: attempt.id,
    title: attempt.customerEmail ? `${NOT_PLACED} · ${attempt.customerEmail}` : NOT_PLACED,
    summary: paymentState(attempt).label,
    badge: <PaymentBadge attempt={attempt} compact />,
    cells: {
      orderNumber: NOT_PLACED,
      customerEmail: attempt.customerEmail || "—",
      status: "—",
      paymentStatus: <PaymentBadge attempt={attempt} />,
      total: orderTotal(attempt) ?? "—"
    }
  };
}
