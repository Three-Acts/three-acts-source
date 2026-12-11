import { isProviderBackedOrder, providerOrderFulfillmentOptions, type CmsField, type CmsRecord } from "../cms/types";

export function canDeleteEditorRecord(collectionId: string | null, record: CmsRecord | null): boolean {
  return !record || !isProviderBackedOrder(collectionId ?? "", record.values);
}

/** The API owns which fulfilment changes an editor can make after payment. */
export function orderEditorFields(collectionId: string, fields: CmsField[], savedOrderStatus?: string): CmsField[] {
  if (collectionId !== "orders") return fields;
  if (savedOrderStatus === undefined) return fields.filter(({ key }) => key !== "paymentAttemptId");

  const allowed = providerOrderFulfillmentOptions(savedOrderStatus);
  return fields.map((field) => {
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
