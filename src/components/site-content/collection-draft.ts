import type { FieldTypeOption } from "../field-builder/field-types";
import { keyedChoices, keyedFields, problemsByRow, type FieldDraft, type FieldValues } from "../../lib/field-drafts";
import type { CmsCollection } from "../../cms/types";
import { emptyFieldMessage, newCollectionId, newFieldKey, schemaProblems, toCollection, valueChecks, type SchemaCollection, type SchemaField, type SchemaFieldType } from "../../cms/site-schema";

export type CollectionDraft = { id: string; label: string; fields: FieldDraft[] };

const RICH_TEXT = "rich-text";

export const fieldTypes: FieldTypeOption[] = [
  { value: "text", label: "Short text", icon: "text" },
  { value: "textarea", label: "Long text", icon: "longText" },
  { value: RICH_TEXT, label: "Formatted text", icon: "richText" },
  { value: "number", label: "Number", icon: "number" },
  { value: "boolean", label: "Yes or no", icon: "toggle" },
  { value: "datetime", label: "Date and time", icon: "date" },
  { value: "image", label: "Image", icon: "image" },
  { value: "video", label: "Video", icon: "video" },
  { value: "file", label: "File", icon: "file" },
  { value: "link", label: "Link", icon: "link" },
  { value: "select", label: "Choice from a list", icon: "select" },
  { value: "reference", label: "Another collection", icon: "reference" }
];

export const emptyCollection = (): CollectionDraft => ({ id: "", label: "", fields: [] });

export const collectionDraft = ({ id, label, fields }: SchemaCollection): CollectionDraft => ({
  id, label, fields: fields.map(({ format, ...field }) => ({ ...field, uid: field.key, type: format ?? field.type }))
});

function toField({ key, label, type, helpText, required, options, collectionId, cardinality }: FieldDraft): SchemaField {
  return {
    key,
    label: label.trim(),
    ...(type === RICH_TEXT ? { type: "textarea" as const, format: RICH_TEXT } : { type: type as SchemaFieldType }),
    ...(helpText?.trim() ? { helpText: helpText.trim() } : {}),
    ...(required === undefined ? {} : { required }),
    ...(type === "select" ? { options: keyedChoices(options) } : {}),
    ...(type === "reference" ? { collectionId, ...(cardinality ? { cardinality } : {}) } : {})
  };
}

export type AppliedDraft = {
  /** The whole definition to save. */
  collections: SchemaCollection[];
  /** This collection in it. */
  saved: SchemaCollection;
  /** What's wrong with this collection: `label` for its name, then by the row's `uid` and the part of it after that. */
  problems: Record<string, string>;
};

/** `items` says what a saved collection's items hold, by field key. Undefined while that isn't known; saving checks it again. */
export function applyDraft(draft: CollectionDraft, collections: readonly SchemaCollection[], { items, taken }: { items?: (key: string) => FieldValues; taken?: readonly string[] } = {}): AppliedDraft {
  const id = draft.id || newCollectionId(draft.label, collections);
  const saved: SchemaCollection = { id, label: draft.label.trim(), fields: keyedFields(draft.fields.map(toField), newFieldKey) };
  const next = draft.id ? collections.map((collection) => collection.id === id ? saved : collection) : [...collections, saved];
  const found = schemaProblems(next, collections, taken);
  for (const { field, needs } of items ? valueChecks(collections, next) : []) {
    if (needs === "filled" && items?.(field.key).empty) found[`${id}.${field.key}.required`] = emptyFieldMessage(field.label);
  }
  const rows = saved.fields.map(({ key }, index) => ({ place: `${id}.${key}`, uid: draft.fields[index].uid }));
  return { collections: next, saved, problems: { ...(found[id] ? { label: found[id] } : {}), ...problemsByRow(found, rows) } };
}

/** The collection as the item editor will show it. A field without a name yet still shows its control. */
export function previewCollection({ fields, ...saved }: SchemaCollection): CmsCollection {
  return toCollection({ ...saved, fields: fields.map((field) => ({
    ...field,
    label: field.label || "Field name",
    ...(field.options ? { options: field.options.filter(({ label }) => label) } : {})
  })) });
}
