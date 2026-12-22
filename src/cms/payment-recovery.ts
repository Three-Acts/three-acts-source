/**
 * Payments that need checking, as `/finance/recovery` returns them, and the
 * decisions only a person can make. The pinned SDK predates both.
 */
export type RecoveryAttempt = {
  id: string;
  provider: string;
  /** The payment's reference at the provider, once it is known. */
  reference: string | null;
  /** A checkout that ended is listed only when a person must look at its payment. */
  status: "reserved" | "pending" | "failed" | "expired";
  createdAt: string;
  overdue: boolean;
  checks: number;
  nextCheck: string | null;
  issue: "credentials" | "mismatch" | "unavailable" | "late_payment" | null;
};

export type RecoveryQueue = { available: false } | { available: true; attempts: RecoveryAttempt[]; more: boolean };

export type PaymentDecision = "close_unpaid" | "late_payment_handled";

export const resolvePaymentPath = "/finance/resolve";

const hasEnded = ({ status }: RecoveryAttempt) => status === "failed" || status === "expired";

/**
 * What an administrator may decide about a payment. A checkout still on
 * schedule has nothing to decide: the customer may be paying right now.
 */
export function decisionFor(attempt: RecoveryAttempt): PaymentDecision | undefined {
  if (hasEnded(attempt)) return "late_payment_handled";
  return attempt.overdue || attempt.issue ? "close_unpaid" : undefined;
}

export const providerName = (provider: string) => provider.charAt(0).toUpperCase() + provider.slice(1);

/** What happened to a payment and what to do about it. */
export function describeAttempt(attempt: RecoveryAttempt): { title: string; problem?: string } {
  const provider = providerName(attempt.provider);
  if (hasEnded(attempt)) {
    if (attempt.issue === "mismatch") {
      return { title: "Paid, but it doesn’t match", problem: `The amount or currency in ${provider} isn’t what this checkout asked for, so there is no order. Refund it in ${provider}.` };
    }
    if (attempt.issue === "credentials") {
      return { title: "Paid with other payment keys", problem: `The website’s payment keys changed during this checkout, so there is no order. Find the payment in ${provider} and refund it.` };
    }
    return { title: "Paid after the checkout ended", problem: `There is no order for this payment. Refund it in ${provider}, or agree with the customer what happens next.` };
  }
  const title = attempt.issue === "mismatch" ? "Payment doesn’t match"
    : attempt.status === "reserved" ? "Starting payment" : "Waiting for payment";
  const cause = attempt.issue === "credentials" ? "The website’s payment keys changed or stopped working. Check them in its Vercel project."
    : attempt.issue === "mismatch" ? `The amount or currency in ${provider} isn’t what this checkout asked for, so it can’t become an order. Close the checkout.`
    : attempt.issue ? "The last check didn’t get an answer. It’s checked again automatically."
    : attempt.overdue ? "Make sure the scheduled payment check is running." : undefined;
  return { title, problem: attempt.overdue ? `Open for more than two hours. ${cause}` : cause };
}

/** The line that opens the list. */
export function queueSummary({ attempts, more }: { attempts: RecoveryAttempt[]; more: boolean }): { text: string; attention: boolean } {
  const waiting = attempts.filter(decisionFor).length;
  const count = waiting || attempts.length;
  const number = `${count}${more ? "+" : ""}`;
  const one = number === "1";
  if (waiting) return { text: `${number} ${one ? "payment needs" : "payments need"} attention`, attention: true };
  return { text: count ? `${number} open ${one ? "payment" : "payments"}` : "No open payments", attention: false };
}
