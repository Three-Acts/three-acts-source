import type { SelectOption } from "../atoms";
import { keyedChoices, keyedFields, type FieldDraft } from "../../lib/field-drafts";
import { newCollectionId, newFieldKey, schemaProblems, type SchemaCollection, type SchemaField, type SchemaFieldType } from "../../cms/site-schema";

export type CollectionDraft = { id: string; label: string; fields: FieldDraft[] };

const RICH_TEXT = "rich-text";

export const fieldTypes: SelectOption[] = [
  { value: "text", label: "Short text" },
  { value: "textarea", label: "Long text" },
  { value: RICH_TEXT, label: "Formatted text" },
  { value: "number", label: "Number" },
  { value: "boolean", label: "Yes or no" },
  { value: "datetime", label: "Date and time" },
  { value: "image", label: "Image" },
  { value: "video", label: "Video" },
  { value: "file", label: "File" },
  { value: "link", label: "Link" },
  { value: "select", label: "Choice from a list" },
  { value: "reference", label: "Another collection" }
];

export const emptyCollection = (): CollectionDraft => ({ id: "", label: "", fields: [] });

export const collectionDraft = ({ id, label, fields }: SchemaCollection): CollectionDraft => ({
  id, label, fields: fields.map(({ format, ...field }) => ({ ...field, uid: field.key, type: format ?? field.type }))
});

function toField({ key, label, type, required, options, collectionId, cardinality }: FieldDraft): SchemaField {
  return {
    key,
    label: label.trim(),
    ...(type === RICH_TEXT ? { type: "textarea" as const, format: RICH_TEXT } : { type: type as SchemaFieldType }),
    ...(required === undefined ? {} : { required }),
    ...(type === "select" ? { options: keyedChoices(options) } : {}),
    ...(type === "reference" ? { collectionId, ...(cardinality ? { cardinality } : {}) } : {})
  };
}

/** The whole definition to save, and what's wrong with this collection by row (`label` for its name). */
export function applyDraft(draft: CollectionDraft, collections: readonly SchemaCollection[]): { collections: SchemaCollection[]; id: string; problems: Record<string, string> } {
  const id = draft.id || newCollectionId(draft.label, collections);
  const saved: SchemaCollection = { id, label: draft.label.trim(), fields: keyedFields(draft.fields.map(toField), newFieldKey) };
  const next = draft.id ? collections.map((collection) => collection.id === id ? saved : collection) : [...collections, saved];
  // Names are compared in order, so this collection goes last to be the one that's told it repeats another.
  const found = schemaProblems([...next.filter((collection) => collection !== saved), saved]);
  const problems: Record<string, string> = found[id] ? { label: found[id] } : {};
  saved.fields.forEach(({ key }, index) => {
    const problem = found[`${id}.${key}`];
    if (problem) problems[draft.fields[index].uid] = problem;
  });
  return { collections: next, id, problems };
}
