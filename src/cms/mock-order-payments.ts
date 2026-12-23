import { findWorkspace, workspaceCapabilities } from "@three-acts/authoring/agency";
import { ApiRequestError } from "@three-acts/sdk";
import { mockAuthClient } from "../auth/mock-auth-client";
import { mockAgencyDocument } from "./mock-agency";
import { withMockFailures } from "./mock-faults";
import { noPayments, type OrderPayments, type RecoveryAttempt } from "./payment-recovery";

const LATENCY_MS = 250;
const MINUTE = 60_000;
const OVERDUE = 120 * MINUTE;

const isOpen = ({ status }: Pick<RecoveryAttempt, "status">) => status === "reserved" || status === "pending";
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString();

type Sample = Partial<RecoveryAttempt> & Pick<RecoveryAttempt, "id" | "createdAt">;

/** One payment for each thing that can be going on with it. */
const samples: Sample[] = [
  // The provider reported another amount.
  { id: "payment-other-amount", reference: "cs_sample_3", createdAt: "2026-08-31T09:20:00.000Z", issue: "mismatch", paid: { amount: 129, currency: "USD" },
    amount: 149, customerName: "Nomsa Dube", customerEmail: "nomsa.dube@gmail.com", items: [{ name: "Web App (Astro Static Site)", quantity: 1 }] },
  // Paid after the checkout ended.
  { id: "payment-too-late", reference: "cs_sample_6", createdAt: "2026-08-30T14:05:00.000Z", status: "expired", issue: "late_payment",
    amount: 79, customerName: "Thomas Berg", customerEmail: "thomas.berg@outlook.com", items: [{ name: "Studio Theme", quantity: 1 }] },
  // Another amount, and the checkout has ended.
  { id: "payment-ended-other-amount", reference: "pay_sample_4", provider: "paystack", createdAt: "2026-08-29T12:31:00.000Z", status: "expired", issue: "mismatch", paid: { amount: 900, currency: "ZAR" },
    amount: 1450, currency: "ZAR", customerName: "Pieter Khumalo", customerEmail: "pieterkhumalo@gmail.com", items: [{ name: "Account Module", quantity: 2 }, { name: "Setup Service", quantity: 1 }] },
  // Paid to an account the website no longer uses. The checkout's details are gone.
  { id: "payment-other-account", reference: "cs_sample_1", createdAt: "2026-08-28T07:44:00.000Z", status: "failed", issue: "credentials", amount: 49 },
  // It doesn't match, but the provider didn't say what was paid.
  { id: "payment-mismatch", reference: "cs_sample_5", createdAt: "2026-08-31T10:02:00.000Z", issue: "mismatch",
    amount: 59, customerName: "Zoe Ferreira", customerEmail: "zoeferreira@studio.io", items: [{ name: "Checkout Module", quantity: 1 }] },
  // Nobody has paid for more than two hours.
  { id: "payment-overdue", reference: "cs_sample_2", createdAt: "2026-08-31T06:12:00.000Z",
    amount: 129, customerName: "Lindiwe Maseko", customerEmail: "lindi.maseko@gmail.com", items: [{ name: "API App (Vercel Functions)", quantity: 1 }] },
  { id: "payment-test", reference: "cs_sample_7", createdAt: "2026-08-31T08:30:00.000Z", test: true,
    amount: 49, customerName: "Bramblewood Digital", customerEmail: "hello@bramblewooddigital.com", items: [{ name: "Account Module", quantity: 1 }] },
  // The last check got no answer.
  { id: "payment-no-answer", reference: "cs_sample_9", createdAt: minutesAgo(35), issue: "unavailable",
    amount: 208, customerName: "Carien Mthembu", customerEmail: "carien.mthembu85@works.co", items: [{ name: "Studio Theme", quantity: 1 }, { name: "SEO Pack", quantity: 1 }] },
  // The customer may be paying right now.
  { id: "payment-on-schedule", status: "reserved", createdAt: minutesAgo(4),
    amount: 88, customerName: "Kea Naidoo", customerEmail: "kea.naidoo@proton.me", items: [{ name: "Account Module", quantity: 1 }] }
];

let attempts: RecoveryAttempt[] = samples.map((sample, index) => ({
  provider: "stripe", reference: null, status: "pending", overdue: false, checks: 3, nextCheck: null, issue: null, paid: null,
  orderNumber: `TA-${10821 + index}`, currency: "USD", customerName: "", customerEmail: "", items: [], ...sample
}));

/** Payments aren't kept per sample site, but as on the API only a site's administrators see and settle them. */
export function createMockOrderPayments(workspaceKey: string): OrderPayments {
  const mayOperate = () => {
    const person = mockAuthClient.getUser();
    const agency = mockAgencyDocument();
    const workspace = findWorkspace(agency, workspaceKey);
    return Boolean(person && workspace && workspaceCapabilities(agency, person.id, workspace).manageSites);
  };
  return withMockFailures<OrderPayments>({
    async list() {
      await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
      if (!mayOperate()) return noPayments;
      return {
        attempts: attempts.map((attempt) => ({ ...attempt, overdue: isOpen(attempt) && Date.now() - Date.parse(attempt.createdAt) >= OVERDUE })),
        more: false
      };
    },
    async resolve(attemptId, action) {
      await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
      if (!mayOperate()) throw new ApiRequestError("api", "forbidden", "Finance requires a site administrator.", 403);
      const attempt = attempts.find(({ id }) => id === attemptId);
      if (!attempt) throw new ApiRequestError("api", "checkout_not_found", "Payment attempt not found.", 404);
      if (action === "late_payment_handled" && isOpen(attempt)) {
        throw new ApiRequestError("api", "no_late_payment", "This attempt has no late payment. Refresh the list.", 409);
      }
      // A payment that doesn't match is still money to refund, so it stays listed after its checkout closes.
      const refundDue = action === "close_unpaid" && attempt.issue === "mismatch";
      attempts = refundDue
        ? attempts.map((other) => other === attempt ? { ...attempt, status: "expired" } : other)
        : attempts.filter((other) => other !== attempt);
      return { attemptId, status: "expired" };
    }
  }, "payments.", LATENCY_MS);
}
