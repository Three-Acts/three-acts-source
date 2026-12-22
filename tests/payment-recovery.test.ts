import assert from "node:assert/strict";
import { test } from "node:test";
import { decisionFor, describeAttempt, queueSummary, type RecoveryAttempt } from "../src/cms/payment-recovery.ts";

const attempt = (values: Partial<RecoveryAttempt> = {}): RecoveryAttempt => ({
  id: "a", provider: "stripe", reference: "cs_1", status: "pending", createdAt: "2026-12-22T08:00:00.000Z",
  overdue: false, checks: 0, nextCheck: null, issue: null, ...values
});
const issues = ["credentials", "mismatch", "unavailable", "late_payment", null] as const;

test("a checkout the customer may still be paying has nothing to decide", () => {
  for (const status of ["reserved", "pending"] as const) {
    assert.equal(decisionFor(attempt({ status })), undefined);
    assert.equal(describeAttempt(attempt({ status })).problem, undefined);
  }
});

test("an open payment can be closed once something is wrong with it", () => {
  assert.equal(decisionFor(attempt({ overdue: true })), "close_unpaid");
  for (const issue of ["credentials", "mismatch", "unavailable"] as const) assert.equal(decisionFor(attempt({ issue })), "close_unpaid");
});

test("a payment for a checkout that ended can only be marked as handled, whatever is wrong with it", () => {
  for (const status of ["failed", "expired"] as const) {
    for (const issue of issues) {
      assert.equal(decisionFor(attempt({ status, issue })), "late_payment_handled");
      assert.match(describeAttempt(attempt({ status, issue })).problem ?? "", /no order.*Stripe/s);
    }
  }
});

test("every payment that needs a decision says why", () => {
  for (const status of ["reserved", "pending", "failed", "expired"] as const) {
    for (const issue of issues) {
      for (const overdue of [true, false]) {
        const item = attempt({ status, issue, overdue });
        assert.equal(Boolean(describeAttempt(item).problem), Boolean(decisionFor(item)), JSON.stringify(item));
      }
    }
  }
});

test("the summary counts what needs attention first", () => {
  const late = attempt({ status: "expired", issue: "late_payment" });
  assert.deepEqual(queueSummary({ attempts: [], more: false }), { text: "No open payments", attention: false });
  assert.deepEqual(queueSummary({ attempts: [attempt()], more: false }), { text: "1 open payment", attention: false });
  assert.deepEqual(queueSummary({ attempts: [attempt(), attempt()], more: false }), { text: "2 open payments", attention: false });
  assert.deepEqual(queueSummary({ attempts: [attempt(), late], more: false }), { text: "1 payment needs attention", attention: true });
  assert.deepEqual(queueSummary({ attempts: [late], more: true }), { text: "1+ payments need attention", attention: true });
});
