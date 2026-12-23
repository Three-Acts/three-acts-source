import { isProviderBackedOrder, providerOrderFulfillmentOptions, type CmsField, type CmsRecord } from "../cms/types";

export function canDeleteEditorRecord(collectionId: string | null, record: CmsRecord | null): boolean {
  return !record || !isProviderBackedOrder(collectionId ?? "", record.values);
}

export function orderRefundSummary(record: CmsRecord | null): string | undefined {
  if (!record) return;
  const { total, refundedTotal, currency } = record.values;
  if (typeof refundedTotal !== "number" || refundedTotal <= 0 || typeof total !== "number") return;
  return `Net paid ${currency} ${(total - refundedTotal).toFixed(2)}. Set by the payment provider.`;
}

/** Paid in the provider's test mode, so no money was taken. */
export function isTestPayment(collectionId: string, record: Pick<CmsRecord, "values"> | null): boolean {
  return collectionId === "orders" && record?.values.testPayment === true;
}

const deliveryKeys = ["shippingName", "shippingAddress", "shippingCity", "shippingPostalCode", "shippingCountry"];

/** The API owns which fulfilment changes an editor can make after payment. */
export function orderEditorFields(
  collectionId: string, fields: CmsField[], savedOrderStatus?: string, refundSummary?: string, delivery = false, testPayment = false
): CmsField[] {
  if (collectionId === "customers") {
    return fields.map((field) => field.key === "totalOrders" || field.key === "lifetimeValue"
      ? { ...field, helpText: [field.helpText, "Test payments aren’t counted."].filter(Boolean).join(" ") } : field);
  }
  if (collectionId !== "orders") return fields;
  // The editor opens a test payment with a Payment section that says so and holds its reference.
  const shownAbove = testPayment ? ["testPayment", "paymentAttemptId"] : ["testPayment"];
  const visible = fields.filter(({ key }) => !shownAbove.includes(key) && !key.startsWith("billing") && (!delivery || !deliveryKeys.includes(key)))
    .map((field) => testPayment ? { ...field, editorSection: "Order" } : field);
  if (delivery) {
    for (const key of deliveryKeys) {
      const field = fields.find((item) => item.key === key);
      if (field) visible.push({ ...field, editorSection: "Delivery address", readOnly: savedOrderStatus !== undefined || field.readOnly });
    }
    for (const field of fields) {
      if (field.key.startsWith("billing")) visible.push({ ...field, editorSection: "Billing address" });
    }
  }
  if (savedOrderStatus === undefined) return visible.filter(({ key }) => key !== "paymentAttemptId" && key !== "refundedTotal");

  const allowed = providerOrderFulfillmentOptions(savedOrderStatus);
  return visible.filter(field => field.key !== "refundedTotal" || refundSummary).map((field) => {
    if (field.key === "refundedTotal") {
      return { ...field, readOnly: true, helpText: refundSummary };
    }
    if (field.key === "paymentStatus") {
      return { ...field, readOnly: true, helpText: "Set by the payment provider." };
    }
    if (field.key === "status" && field.type === "select") {
      const options = field.options.filter((option) => allowed.includes(option.value));
      return options.length > 1 ? { ...field, options } : { ...field, readOnly: true };
    }
    return field;
  });
}
