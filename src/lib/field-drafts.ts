import { choiceValueFrom, type Choice } from "./field-keys";

/** A field while someone edits it. A new one has no key until it's saved. */
export type FieldDraft = {
  /** Stable while the row is open, whatever happens to its name or place. */
  uid: string;
  key: string;
  label: string;
  /** One of the editor's own type choices. */
  type: string;
  helpText?: string;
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

/** What a saved field's items hold, as far as changing the field goes. */
export type FieldValues = {
  /** Some text has a line break, so it can't become short text. */
  paragraphs: boolean;
  /** Some item has nothing here, so the field can't become required. */
  empty: boolean;
};

type StoredItem = { values: Record<string, unknown>; liveValues?: Record<string, unknown> | null };

/** Looks at the working and the live values of every item. */
export function fieldValues(items: readonly StoredItem[], key: string): FieldValues {
  const values = items.flatMap((item) => [item.values, ...(item.liveValues ? [item.liveValues] : [])]).map((stored) => stored[key]);
  return {
    paragraphs: values.some((value) => typeof value === "string" && /[\r\n]/.test(value)),
    empty: values.some((value) => value === undefined || value === null || value === "")
  };
}

/** Whether a field may become `type`. A saved one keeps its values, so it can only switch between short and long text. */
export function canBecome(saved: string | undefined, type: string, values: FieldValues | undefined): boolean {
  if (saved === undefined || type === saved) return true;
  if (saved === "text") return type === "textarea";
  return saved === "textarea" && type === "text" && !values?.paragraphs;
}

/** Moves each problem from the place it was saved under to the row that shows it, by `uid`. */
export function problemsByRow(found: Record<string, string>, rows: ReadonlyArray<{ place: string; uid: string }>): Record<string, string> {
  return Object.fromEntries(rows.flatMap(({ place, uid }) => Object.entries(found)
    .filter(([key]) => key === place || key.startsWith(`${place}.`))
    .map(([key, problem]) => [uid + key.slice(place.length), problem])));
}
