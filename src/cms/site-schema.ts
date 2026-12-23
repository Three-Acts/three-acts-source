import { collectionRegistry, toSnakeCase, type CmsCollection, type CmsField } from "@three-acts/authoring/cms";
import type { LinkField } from "./types";
import { choiceProblems, customIdFrom, fieldKeyFrom, isOneLine, isRenamed, labelProblem, repeatedNames, type Choice } from "../lib/field-keys";

/**
 * The collections an agency administrator defines for one website, as
 * `/schema` stores them. The API validates every change again. The checks here
 * decide what the editor offers, and keep the mock on the same rules.
 */
export type SchemaFieldType =
  | "text" | "textarea" | "number" | "boolean" | "datetime"
  | "image" | "video" | "file" | "link" | "select" | "reference";

export type SchemaField = {
  key: string;
  label: string;
  type: SchemaFieldType;
  /** One line under the field's name in the item editor. */
  helpText?: string;
  required?: boolean;
  /** Long text only. */
  format?: "rich-text";
  /** References only. */
  collectionId?: string;
  cardinality?: "single" | "multiple";
  /** Choices only. */
  options?: Choice[];
};
export type SchemaCollection = { id: string; label: string; fields: SchemaField[] };
export type SiteSchema = { version: number; collections: SchemaCollection[] };
export type SchemaRemovalTarget = { collectionId: string } & ({ kind: "collection" } | { kind: "field"; fieldKey: string });
export type SchemaRemoval = SchemaRemovalTarget & { expectedVersion: number };

export const MAX_COLLECTIONS = 16;
export const MAX_FIELDS = 24;
export const MAX_HELP = 160;
const MAX_ID = 39;
const MAX_BYTES = 65_536;

const reservedKeys = new Set(["id", "publishStatus", "createdAt", "modifiedAt", "liveValues", "title", "slug", "prototype"]);
const reservedColumns = new Set(["tableoid", "xmin", "cmin", "xmax", "cmax", "ctid"]);

export function isFieldKey(key: string): boolean {
  return /^[a-z][A-Za-z0-9]{0,31}$/.test(key) && !reservedKeys.has(key) &&
    !reservedColumns.has(toSnakeCase(key)) && !Object.hasOwn(Object.prototype, key);
}

export function newFieldKey(label: string, fields: readonly SchemaField[]): string {
  // Two keys that share a database column would collide even though they differ here.
  const taken = new Set(fields.map(({ key }) => toSnakeCase(key)));
  return fieldKeyFrom(label, (key) => isFieldKey(key) && !taken.has(toSnakeCase(key)));
}

export function newCollectionId(label: string, collections: readonly SchemaCollection[]): string {
  const taken = new Set([...collectionRegistry, ...collections].map(({ id }) => id));
  return customIdFrom(label, MAX_ID, (id) => !taken.has(id));
}

const media = {
  image: { type: "image", bucket: "cms-assets", accept: "image/*" },
  video: { type: "video", bucket: "cms-assets", accept: "video/*" },
  file: { type: "file", bucket: "cms-assets" }
} as const;

function toField({ key, label, type, helpText, required, format, collectionId = "", cardinality, options = [] }: SchemaField): CmsField {
  const base = { key, label: label.trim(), ...(helpText ? { helpText } : {}), ...(required === undefined ? {} : { required }) };
  switch (type) {
    case "image":
    case "video":
    case "file":
      return { ...base, ...media[type] };
    case "link":
      return { ...base, type, fragments: false } satisfies LinkField as CmsField;
    case "select":
      return { ...base, type, options };
    case "reference":
      return { ...base, type, collectionId, ...(cardinality ? { cardinality } : {}) };
    case "textarea":
      return { ...base, type, ...(format ? { format } : {}) };
    default:
      return { ...base, type };
  }
}

/** The collection the API serves for a definition: every item also has a title and a slug. */
export function toCollection({ id, label, fields }: SchemaCollection): CmsCollection {
  return {
    id,
    label: label.trim(),
    tableName: `cms_extra_${id.slice("custom-".length).replaceAll("-", "_")}`,
    mode: "editorial",
    group: "Content",
    titleField: "title",
    fields: [
      { key: "title", label: "Title", type: "text", required: true },
      { key: "slug", label: "Slug", type: "slug", required: true },
      ...fields.map(toField)
    ],
    listColumns: [
      { key: "title", label: "Name" },
      { key: "publishStatus", label: "Status", valueType: "status" },
      { key: "modifiedAt", label: "Modified", valueType: "datetime" }
    ]
  };
}

/** Problems by place: a collection's id, `<collection id>.<field key>`, or a part of the field after that. */
export type SchemaProblems = Record<string, string>;

function fieldProblems(place: string, field: SchemaField, old: SchemaField | undefined, collectionIds: ReadonlySet<string>): SchemaProblems {
  const { collectionId = "", helpText = "", options, type } = field;
  return {
    ...(helpText !== (old?.helpText ?? "") && (helpText.length > MAX_HELP || !isOneLine(helpText)) ? { [`${place}.helpText`]: `Use one line of up to ${MAX_HELP} characters.` } : {}),
    ...(type === "select" && JSON.stringify(options) !== JSON.stringify(old?.options ?? null) ? choiceProblems(place, options, old?.options) : {}),
    ...(type === "reference" && !old && !collectionIds.has(collectionId) ? { [`${place}.collectionId`]: "Choose which collection it links to." } : {})
  };
}

/**
 * Checks what's new or different from `saved`. A developer may have saved
 * names these rules wouldn't allow. `taken` are the names of the website's
 * built-in collections.
 */
export function schemaProblems(collections: readonly SchemaCollection[], saved: readonly SchemaCollection[] = [], taken: readonly string[] = []): SchemaProblems {
  let problems: SchemaProblems = {};
  const ids = new Set(collections.map(({ id }) => id));
  const before = new Map(saved.map((collection) => [collection.id, collection]));
  const renamed = ({ id, label }: SchemaCollection) => isRenamed(label, before.get(id));
  const repeated = repeatedNames(collections, renamed, taken);
  for (const collection of collections) {
    const { id, label, fields } = collection;
    const problem = renamed(collection) ? labelProblem(label, "Give the collection a name.") ?? (repeated.has(collection) ? `You already have a collection called ${label.trim()}.` : undefined) : undefined;
    if (problem) problems[id] = problem;
    const savedFields = new Map(before.get(id)?.fields.map((field) => [field.key, field]));
    const renamedField = ({ key, label }: SchemaField) => isRenamed(label, savedFields.get(key));
    const repeatedFields = repeatedNames(fields, renamedField, ["title", "slug"]);
    for (const field of fields) {
      const place = `${id}.${field.key}`;
      const name = (renamedField(field) ? labelProblem(field.label, "Give the field a name.") : undefined) ??
        (repeatedFields.has(field) ? "Another field in this collection has this name." : undefined);
      problems = { ...problems, ...(name ? { [place]: name } : {}), ...fieldProblems(place, field, savedFields.get(field.key), ids) };
    }
  }
  return problems;
}

/** The part of a field its saved items depend on. Plain text can be short or long. */
const contract = ({ key, type, format, collectionId, cardinality }: SchemaField) =>
  JSON.stringify([key, type === "textarea" && !format ? "text" : type, format, collectionId, cardinality]);

// The API answers with the same words.
export const paragraphsMessage = (label: string) => `“${label}” has paragraphs in saved items, so it can’t become short text.`;
export const emptyFieldMessage = (label: string) => `“${label}” is empty in some items. Fill it in everywhere before you make it required.`;

/** Changes that depend on what items hold: long text made short, and fields newly required. */
export function valueChecks(previous: readonly SchemaCollection[], next: readonly SchemaCollection[]): Array<{ collectionId: string; field: SchemaField; needs: "single-line" | "filled" }> {
  return previous.flatMap((collection) => (next.find(({ id }) => id === collection.id)?.fields ?? []).flatMap((field) => {
    const old = collection.fields.find(({ key }) => key === field.key);
    return [
      ...(old?.type === "textarea" && field.type === "text" ? [{ collectionId: collection.id, field, needs: "single-line" as const }] : []),
      ...(field.required && !old?.required ? [{ collectionId: collection.id, field, needs: "filled" as const }] : [])
    ];
  }));
}

/** The API's rules for a saved change, for the mock. Returns the refusal, or undefined. */
export function schemaChangeProblem(previous: readonly SchemaCollection[], next: readonly SchemaCollection[]): string | undefined {
  if (next.length > MAX_COLLECTIONS) return `Use up to ${MAX_COLLECTIONS} collections.`;
  if (new TextEncoder().encode(JSON.stringify(next)).length > MAX_BYTES) return "Supply up to 64 KiB of collection definitions.";
  if (new Set(next.map(({ id }) => id)).size !== next.length) return "Two collections have the same ID.";
  for (const { id, fields } of next) {
    if (id.length > MAX_ID || !/^custom-[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id) || collectionRegistry.some((item) => item.id === id)) return `${id} isn’t a valid collection ID.`;
    if (fields.length > MAX_FIELDS) return `Use up to ${MAX_FIELDS} fields in a collection.`;
    const columns = fields.map(({ key }) => toSnakeCase(key));
    if (fields.some(({ key }) => !isFieldKey(key)) || new Set(columns).size !== columns.length) return `${id} has a field key that can’t be used.`;
  }
  const [problem] = Object.values(schemaProblems(next, previous));
  if (problem) return problem;
  for (const collection of previous) {
    const match = next.find(({ id }) => id === collection.id);
    if (!match) return "Use the guarded removal command to remove a collection.";
    for (const field of collection.fields) {
      const kept = match.fields.find(({ key }) => key === field.key);
      if (!kept || contract(kept) !== contract(field)) return "Use guarded removal for a field or a migration to change its contract.";
      if (field.options?.some(({ value }) => !kept.options?.some((option) => option.value === value))) {
        return `Keep every existing option of ${field.label}. Saved items may use it, so options can be added or renamed only.`;
      }
    }
  }
}
