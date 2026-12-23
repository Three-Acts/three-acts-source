import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiRequestError } from "@three-acts/sdk";
import type { ApiFetch } from "@three-acts/sdk/auth";
import { decisionFor, describePayment, listOrder, matchesPayment, noPayments, orderTotal, paidAmount, paymentState, restOrderPayments, type RecoveryAttempt } from "../src/cms/payment-recovery.ts";

const attempt = (values: Partial<RecoveryAttempt> = {}): RecoveryAttempt => ({
  id: "a", provider: "stripe", reference: "cs_1", status: "pending", createdAt: "2026-12-22T08:00:00.000Z",
  overdue: false, checks: 0, nextCheck: null, issue: null,
  amount: 149, currency: "USD", customerName: "Ana", customerEmail: "ana@shop.example", items: [{ name: "Theme", quantity: 1 }], paid: null, ...values
});
const statuses = ["reserved", "pending", "failed", "expired"] as const;
const issues = ["credentials", "mismatch", "unavailable", "late_payment", null] as const;

test("a checkout the customer may still be paying is waiting, with nothing to decide", () => {
  for (const status of ["reserved", "pending"] as const) {
    for (const issue of [null, "unavailable"] as const) {
      const item = attempt({ status, issue });
      assert.equal(decisionFor(item), undefined);
      assert.equal(paymentState(item).label, "Waiting");
      assert.match(describePayment(item), /The customer may still be paying\.$/);
    }
  }
});

test("an open payment can be closed once it is overdue or can’t become an order", () => {
  assert.equal(decisionFor(attempt({ overdue: true }))?.button, "Close as unpaid");
  assert.equal(decisionFor(attempt({ overdue: true, issue: "unavailable" }))?.button, "Close as unpaid");
  assert.equal(decisionFor(attempt({ issue: "credentials" }))?.button, "Close as unpaid");
  assert.equal(decisionFor(attempt({ issue: "mismatch" }))?.button, "Close checkout");
  for (const values of [{ overdue: true }, { issue: "mismatch" }] as const) assert.equal(decisionFor(attempt(values))?.action, "close_unpaid");
});

test("a payment for a checkout that ended can only be marked as handled, whatever is wrong with it", () => {
  for (const status of ["failed", "expired"] as const) {
    for (const issue of issues) {
      const item = attempt({ status, issue });
      assert.equal(decisionFor(item)?.action, "late_payment_handled");
      assert.equal(paymentState(item).label, "Needs review");
      assert.match(describePayment(item), /so there is no order\. (Refund|Contact)/);
    }
  }
});

test("each situation has its own sentence, with the provider and amounts from the payment", () => {
  const paid = { amount: 900, currency: "ZAR" };
  const cases: [Partial<RecoveryAttempt>, string][] = [
    [{ overdue: true }, "The customer still hasn’t paid after two hours."],
    [{ issue: "mismatch", paid: { amount: 129, currency: "USD" } }, "Stripe shows $129.00, but the order total is $149.00, so the order can’t be placed."],
    [{ issue: "mismatch" }, "The payment in Stripe doesn’t match the order, so the order can’t be placed."],
    [{ issue: "mismatch", paid: { amount: 149, currency: "USD" } }, "The payment in Stripe doesn’t match the order, so the order can’t be placed."],
    [{ issue: "mismatch", status: "expired", provider: "paystack", amount: 1450, currency: "ZAR", paid },
      "Paystack shows ZAR 900.00, but the order total is ZAR 1,450.00, so there is no order. Refund the customer in Paystack first."],
    [{ issue: "late_payment", status: "expired" }, "The customer paid after the checkout ended, so there is no order. Refund them in Stripe first."],
    [{ issue: "credentials", status: "failed" }, "The customer paid, but the payment couldn’t be checked, so there is no order. Contact whoever looks after the website to refund them."],
    [{ issue: "credentials" }, "This payment couldn’t be checked. Contact whoever looks after the website."],
    [{ issue: "unavailable" }, "Stripe didn’t answer, so this payment couldn’t be checked. The customer may still be paying."],
    [{ issue: "unavailable", overdue: true }, "This payment couldn’t be checked. Contact whoever looks after the website."]
  ];
  for (const [values, sentence] of cases) assert.equal(describePayment(attempt(values)).replaceAll("\u00a0", " "), sentence);
});

test("a test payment says so and never asks for a refund", () => {
  for (const status of statuses) {
    for (const issue of issues) {
      const item = attempt({ status, issue, overdue: true, test: true });
      assert.match(paymentState(item).label, /^Test · /);
      assert.doesNotMatch(`${describePayment(item)} ${decisionFor(item)?.description}`, /refund (them|the)|charged/i);
    }
  }
});

test("a payment without its details, as an older API sends it, still reads as one", () => {
  const { id, provider, reference, createdAt, overdue, checks, nextCheck } = attempt();
  for (const status of statuses) {
    for (const issue of issues) {
      const item: RecoveryAttempt = { id, provider, reference, status, createdAt, overdue, checks, nextCheck, issue };
      assert.equal(orderTotal(item), undefined);
      assert.equal(paidAmount(item), undefined);
      assert.doesNotMatch(describePayment(item), /undefined|NaN|\$/);
      assert.equal(matchesPayment(item, "ana"), false);
    }
  }
});

test("payments to review come before those that are waiting, and otherwise keep their order", () => {
  const ids = listOrder([
    attempt({ id: "waiting-1" }), attempt({ id: "wrong", issue: "mismatch" }), attempt({ id: "waiting-2", issue: "unavailable" }), attempt({ id: "late", status: "expired", issue: "late_payment" })
  ]).map(({ id }) => id);
  assert.deepEqual(ids, ["wrong", "late", "waiting-1", "waiting-2"]);
});

test("search finds a payment by its customer or reference, not by an order number it doesn’t have yet", () => {
  const item = attempt({ orderNumber: "TA-10900" });
  for (const search of ["", " ANA@shop ", "ana", "cs_1"]) assert.equal(matchesPayment(item, search), true, search);
  for (const search of ["TA-10900", "Not placed yet", "theme"]) assert.equal(matchesPayment(item, search), false, search);
});

test("people who may not see payments get none, without an error; a real failure is one", async () => {
  const answering = (answer: () => unknown) => restOrderPayments((async () => answer()) as ApiFetch).list();
  const refuse = (status: number) => () => { throw new ApiRequestError("api", "refused", "No.", status); };
  for (const status of [401, 403, 404]) assert.deepEqual(await answering(refuse(status)), noPayments);
  assert.deepEqual(await answering(() => ({ available: false })), noPayments);
  await assert.rejects(answering(refuse(503)), { status: 503 });
  await assert.rejects(answering(() => { throw new ApiRequestError("network", "network_error", "Offline."); }));
});
