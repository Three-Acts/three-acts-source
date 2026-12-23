import type { CmsRecord } from "./types";

/** Makes the newest paid sample order a test payment and, like the API, leaves it out of the customer's totals. */
export function markSampleTestPayment(records: Record<string, CmsRecord[]>): void {
  const paid = (records.orders ?? []).filter(({ values }) => values.paymentStatus === "paid");
  const order = paid.sort((left, right) => String(right.values.placedAt).localeCompare(String(left.values.placedAt)))[0];
  const customer = records.customers?.find(({ values }) => values.email === order?.values.customerEmail);
  if (!order || !customer) return;
  order.values.testPayment = true;
  order.values.paymentAttemptId = "cs_sample_8"; // Paid at a provider, so like the API's orders it can't be deleted.
  customer.values.totalOrders = Number(customer.values.totalOrders) - 1;
  customer.values.lifetimeValue = Math.round((Number(customer.values.lifetimeValue) - Number(order.values.total)) * 100) / 100;
}
