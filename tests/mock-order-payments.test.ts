import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiRequestError } from "@three-acts/sdk";
import { mockAuthClient } from "../src/auth/mock-auth-client.ts";
import { createMockOrderPayments } from "../src/cms/mock-order-payments.ts";
import { decisionFor, describePayment, noPayments } from "../src/cms/payment-recovery.ts";

const payments = createMockOrderPayments("cedar-house");
const signIn = (email: string) => mockAuthClient.signIn({ email, password: "x" });
const refusedWith = (code: string) => (error: unknown) => error instanceof ApiRequestError && error.code === code;
const find = async (id: string) => (await payments.list()).attempts.find((attempt) => attempt.id === id);

test("the mock shows payments only to a site’s administrators", async () => {
  await signIn("daniel@cedarhouse.example");
  assert.deepEqual(await payments.list(), noPayments);
  await assert.rejects(payments.resolve("payment-overdue", "close_unpaid"), refusedWith("forbidden"));
  await signIn("cameron@studio.example");
  const { attempts } = await payments.list();
  const sentences = attempts.filter(({ test }) => !test).map(describePayment);
  assert.equal(new Set(sentences).size, sentences.length, "one sample for each situation");
  assert.ok(attempts.some((attempt) => !decisionFor(attempt)), "one is still on schedule");
});

test("the mock settles payments as the API does", async () => {
  await signIn("cameron@studio.example");
  await assert.rejects(payments.resolve("payment-overdue", "late_payment_handled"), refusedWith("no_late_payment"));
  await payments.resolve("payment-overdue", "close_unpaid");
  assert.equal(await find("payment-overdue"), undefined);
  await assert.rejects(payments.resolve("payment-overdue", "close_unpaid"), refusedWith("checkout_not_found"));

  await payments.resolve("payment-other-amount", "close_unpaid");
  const closed = await find("payment-other-amount");
  assert.equal(closed && decisionFor(closed)?.action, "late_payment_handled", "its money still has to be refunded");
  await payments.resolve("payment-other-amount", "late_payment_handled");
  assert.equal(await find("payment-other-amount"), undefined);
});
