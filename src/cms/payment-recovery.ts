import { ApiRequestError, siteApiPaths } from "@three-acts/sdk";
import type { ApiFetch } from "@three-acts/sdk/auth";
import { formatCellMoney } from "../lib/table-values";
import type { ListColumnTone } from "./types";

/**
 * Payments without an order yet, as `/finance/recovery` returns them, and the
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
  // What it was for. Older APIs leave these out, and a checkout that ended may have lost them.
  orderNumber?: string;
  /** The order's total, in the currency's main unit. */
  amount?: number;
  currency?: string;
  customerName?: string;
  customerEmail?: string;
  items?: { name: string; quantity: number }[];
  /** What the provider reported, when it isn't what the order asked for. */
  paid?: { amount: number; currency: string } | null;
  /** Made in the provider's test mode. */
  test?: true;
};

export type RecoveryQueue = { available: false } | { available: true; attempts: RecoveryAttempt[]; more: boolean };

export type PaymentDecision = "close_unpaid" | "late_payment_handled";

export type PaymentList = {
  attempts: RecoveryAttempt[];
  /** There are more than the API lists at once. */
  more: boolean;
  /** This person can't see payments (now), so one that is missing isn't known to be settled. */
  hidden?: true;
};

/** The open site's unsettled payments. */
export type OrderPayments = {
  list: () => Promise<PaymentList>;
  resolve: (attemptId: string, action: PaymentDecision) => Promise<unknown>;
};

export const noPayments: PaymentList = { attempts: [], more: false, hidden: true };

const resolvePaymentPath = "/finance/resolve";

export const restOrderPayments = (api: ApiFetch): OrderPayments => ({
  async list() {
    try {
      const queue = await api<RecoveryQueue>(siteApiPaths.recovery());
      return queue.available ? { attempts: queue.attempts, more: queue.more } : noPayments;
    } catch (error) {
      // The server decides who sees payments. Everyone else has their orders, without an error.
      if (error instanceof ApiRequestError && [401, 403, 404].includes(error.status ?? 0)) return noPayments;
      throw error;
    }
  },
  resolve: (attemptId, action) => api(resolvePaymentPath, { method: "POST", body: JSON.stringify({ attemptId, action }) })
});

const hasEnded = ({ status }: RecoveryAttempt) => status === "failed" || status === "expired";

/** Someone has to look at this payment. The others may still settle by themselves. */
const needsReview = (attempt: RecoveryAttempt) => hasEnded(attempt) || attempt.issue === "mismatch" || attempt.issue === "credentials";

/** Payments to review come first. Otherwise the API's order stays: oldest first. */
export function listOrder(attempts: RecoveryAttempt[]): RecoveryAttempt[] {
  return [...attempts.filter(needsReview), ...attempts.filter((attempt) => !needsReview(attempt))];
}

export function paymentState(attempt: RecoveryAttempt): { label: string; tone: ListColumnTone } {
  const [label, tone] = needsReview(attempt) ? ["Needs review", "attention"] as const : ["Waiting", "pending"] as const;
  return { label: attempt.test ? `Test · ${label}` : label, tone };
}

/** Search finds a payment by who made it or its reference, never as if it were an order. */
export function matchesPayment({ customerEmail, customerName, reference }: RecoveryAttempt, search: string): boolean {
  const query = search.trim().toLowerCase();
  return !query || [customerEmail, customerName, reference].some((value) => value?.toLowerCase().includes(query));
}

export const orderTotal = ({ amount, currency }: RecoveryAttempt) => amount === undefined ? undefined : formatCellMoney(amount, currency);

/** What the provider shows: another amount when the payment doesn't match, otherwise the order's total. */
export const paidAmount = (attempt: RecoveryAttempt) => attempt.paid ? formatCellMoney(attempt.paid.amount, attempt.paid.currency) : orderTotal(attempt);

const providerName = (provider: string) => provider.charAt(0).toUpperCase() + provider.slice(1);

/** What's going on with a payment and, when a person has to act, what to do. */
export function describePayment(attempt: RecoveryAttempt): string {
  const provider = providerName(attempt.provider);
  const total = orderTotal(attempt);
  const paid = paidAmount(attempt);
  // The payment can also differ in something other than its amount, or the amounts may not be known.
  const mismatch = paid && total && paid !== total
    ? `${provider} shows ${paid}, but the order total is ${total}`
    : `The payment in ${provider} doesn’t match the order`;
  if (hasEnded(attempt)) {
    // These are only listed once the provider has reported them as paid.
    const [reason, next] = attempt.issue === "credentials"
      ? ["The customer paid, but the payment couldn’t be checked", "Contact whoever looks after the website to refund them."]
      : attempt.issue === "mismatch" ? [mismatch, `Refund the customer in ${provider} first.`]
      : ["The customer paid after the checkout ended", `Refund them in ${provider} first.`];
    return `${reason}, so there is no order. ${attempt.test ? "It was a test, so no money was taken." : next}`;
  }
  if (attempt.issue === "mismatch") return `${mismatch}, so the order can’t be placed.`;
  if (attempt.issue === "credentials" || (attempt.issue && attempt.overdue)) return "This payment couldn’t be checked. Contact whoever looks after the website.";
  if (attempt.issue) return `${provider} didn’t answer, so this payment couldn’t be checked. The customer may still be paying.`;
  return attempt.overdue ? "The customer still hasn’t paid after two hours." : "The customer may still be paying.";
}

export type DecisionCopy = {
  action: PaymentDecision;
  button: string;
  title: string;
  description: string;
  variant: "danger" | "primary";
  done: string;
  failed: string;
};

/**
 * The one thing an administrator may decide about a payment, in words. A
 * checkout still on schedule has nothing to decide: the customer may be
 * paying right now.
 */
export function decisionFor(attempt: RecoveryAttempt): DecisionCopy | undefined {
  const provider = providerName(attempt.provider);
  if (hasEnded(attempt)) {
    return {
      action: "late_payment_handled",
      button: "Mark as handled",
      title: "Mark this payment as handled?",
      description: `${attempt.test ? "It was a test, so there is nothing to refund."
        : attempt.issue === "credentials" ? "Do this once the customer has been refunded."
        : `Do this once you’ve refunded the customer in ${provider}.`} The payment leaves this list for good.`,
      variant: "primary",
      done: "Payment marked as handled",
      failed: "Couldn’t mark the payment as handled"
    };
  }
  if (!attempt.overdue && !needsReview(attempt)) return undefined;
  // The customer may well have paid a wrong amount, so closing doesn't ask for proof that they didn't.
  if (attempt.issue === "mismatch") {
    return {
      action: "close_unpaid",
      button: "Close checkout",
      title: "Close this checkout?",
      description: `Closing puts the items back on sale.${attempt.test ? "" : ` If the customer was charged, refund them in ${provider}.`}`,
      variant: "danger",
      done: "Checkout closed",
      failed: "Couldn’t close the checkout"
    };
  }
  return {
    action: "close_unpaid",
    button: "Close as unpaid",
    title: "Close this payment as unpaid?",
    description: `${attempt.test ? "" : `Check in ${provider} that the customer wasn’t charged. `}Closing puts the items back on sale.`,
    variant: "danger",
    done: "Payment closed as unpaid",
    failed: "Couldn’t close the payment"
  };
}
