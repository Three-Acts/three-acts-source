import { choiceValueFrom, type Choice } from "./field-keys";

/** A field while someone edits it. A new one has no key until it's saved. */
export type FieldDraft = {
  /** Stable while the row is open, whatever happens to its name or place. */
  uid: string;
  key: string;
  label: string;
  /** One of the editor's own type choices. */
  type: string;
  required?: boolean;
  options?: Choice[];
  collectionId?: string;
  cardinality?: "single" | "multiple";
};

export const newFieldDraft = (type: string): FieldDraft => ({ uid: crypto.randomUUID(), key: "", label: "", type });

/** Gives new choices a value from their name. Saved choices keep theirs, so renaming one never orphans what items stored. */
export function keyedChoices(options: readonly Choice[] = []): Choice[] {
  const taken = new Set(options.map(({ value }) => value).filter(Boolean));
  return options.map(({ label, value }) => {
    const next = value || choiceValueFrom(label, (candidate) => !taken.has(candidate));
    taken.add(next);
    return { label: label.trim(), value: next };
  });
}

/** Gives new fields a key from their name, clear of every key already in use. */
export function keyedFields<Field extends { key: string; label: string }>(fields: readonly Field[], newKey: (label: string, taken: Field[]) => string): Field[] {
  const taken = fields.filter(({ key }) => key);
  return fields.map((field) => {
    if (field.key) return field;
    const next = { ...field, key: newKey(field.label, taken) };
    taken.push(next);
    return next;
  });
}
