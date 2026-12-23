import { defaultValueForField, hasPublishWorkflow, isReadOnlyField, parseMultipleValue, uniqueFieldValue } from "@three-acts/authoring/cms";
import { isCustomFormId } from "@three-acts/sdk/forms";
import { numberFromText } from "./number-text";
import { normalizeLinkHref, serializeLinkValue, validateFieldValue, type CmsCollection, type CmsField, type CmsRecord, type CmsRecordValue } from "../cms/types";
import type { CsvTable } from "./csv";
import { transferValue, type ReferenceTransfer } from "./reference-transfer";
import { parseSubmissionSnapshot } from "./form-submission";

/** Map to column indexes, so even a CSV header named “Ignore” remains usable. */
export const IGNORE_COLUMN = "-1";
export type ImportMapping = Record<string, string>;
export type ImportIssue = { row: number; field: string; message: string };

export function importableFields(collection: CmsCollection): CmsField[] {
  return collection.fields.filter((field) => !isReadOnlyField(field) ||
    (collection.id === "form-submissions" && field.key === "customFields"));
}

/** "Published at", "published_at" and "publishedAt" all compare as "publishedat". */
function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Other names a column commonly arrives under. A Webflow export calls every
 * collection's title "Name", so the title field also answers to "Name" (and a
 * field named "name" to "Title").
 */
/** Column names other tools export common fields under. */
const FIELD_ALIASES: Readonly<Record<string, readonly string[]>> = {
  consent: ["legacyConsent"],
  inventory: ["stock", "quantity", "qty"],
  submittedAt: ["submitted", "received", "date", "created"],
  name: ["full name", "customer name", "contact name"],
  submittedBy: ["name", "full name"],
  sourcePath: ["from", "old url", "old path", "source"],
  targetUrl: ["to", "new url", "new path", "target", "destination"],
  statusCode: ["status code", "status", "code", "type"],
  pagePath: ["url", "path", "page url"],
  joinedAt: ["joined", "created", "signed up", "date joined"],
  ogTitle: ["og title", "social title"],
  ogDescription: ["og description", "social description"],
  ogImage: ["og image", "share image", "social image"],
  images: ["image", "image url", "image link", "photo"]
};

function aliasesFor(field: CmsField, collection: CmsCollection): string[] {
  const names = [field.key, field.label, ...(FIELD_ALIASES[field.key] ?? [])];
  const key = normalizeHeader(field.key);
  if (field.key === collection.titleField || key === "title" || key === "name") names.push("name", "title");
  return names.map(normalizeHeader);
}

/**
 * Matches CSV headers to importable fields, ignoring case, spaces and
 * punctuation: first by key or label, then by alias (Name ↔ Title). Each
 * column maps to at most one field.
 */
export function autoMapColumns(headers: string[], collection: CmsCollection): ImportMapping {
  const fields = importableFields(collection);
  const normalized = headers.map(normalizeHeader);
  const used = new Set<number>();
  const mapping: ImportMapping = Object.fromEntries(fields.map((field) => [field.key, IGNORE_COLUMN]));
  const claim = (field: CmsField, candidates: string[]) => {
    if (mapping[field.key] !== IGNORE_COLUMN) return;
    const index = normalized.findIndex((header, column) => !used.has(column) && candidates.includes(header));
    if (index >= 0) {
      used.add(index);
      mapping[field.key] = String(index);
    }
  };
  for (const field of fields) claim(field, [normalizeHeader(field.key), normalizeHeader(field.label)]);
  for (const field of fields) claim(field, aliasesFor(field, collection));
  return mapping;
}

/** The field a column feeds, or null when the column isn't imported. */
export function fieldForColumn(mapping: ImportMapping, column: number): string | null {
  return Object.entries(mapping).find(([, index]) => index === String(column))?.[0] ?? null;
}

/**
 * Points one column at a field, or at nothing (`null`). A field takes one
 * column: the column it had before is released, and any field the column fed
 * stops being imported.
 */
export function mapColumn(mapping: ImportMapping, column: number, fieldKey: string | null): ImportMapping {
  const next: ImportMapping = { ...mapping };
  for (const [key, index] of Object.entries(next)) {
    if (index === String(column)) next[key] = IGNORE_COLUMN;
  }
  if (fieldKey) next[fieldKey] = String(column);
  return next;
}

/** Every importable field left unmapped. */
export function clearMapping(collection: CmsCollection): ImportMapping {
  return Object.fromEntries(importableFields(collection).map((field) => [field.key, IGNORE_COLUMN]));
}

const DATA_LIKE = [
  /^[-+]?[\d.,\s]+%?$/, // numbers, amounts
  /^\d{4}-\d{2}-\d{2}/, // ISO dates
  /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/, // other dates
  /^https?:\/\//i, // links
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/, // email addresses
  /^(true|false|yes|no)$/i // booleans
];

function looksLikeData(cell: string): boolean {
  const value = cell.trim();
  return value.length > 60 || DATA_LIKE.some((pattern) => pattern.test(value));
}

export type HeaderGuess = {
  isHeader: boolean;
  /** First-row cells that name an importable field (by key, label or alias). */
  matches: number;
};

/**
 * Whether a CSV's first record reads as its header row: it names collection
 * fields, or it is a row of short, distinct labels sitting over values that
 * look like data (numbers, dates, links, emails, yes/no).
 */
export function guessHeaderRow(records: string[][], collection: CmsCollection): HeaderGuess {
  const [first, ...rest] = records;
  if (!first?.length) return { isHeader: false, matches: 0 };
  const names = new Set(importableFields(collection).flatMap((field) => aliasesFor(field, collection)));
  const matches = first.filter((cell) => names.has(normalizeHeader(cell))).length;
  if (matches > 0) return { isHeader: true, matches };
  const cells = first.map((cell) => cell.trim());
  const labels = cells.every(Boolean) && new Set(cells).size === cells.length && !cells.some(looksLikeData);
  const dataBelow = rest.slice(0, 5).some((row) => row.some(looksLikeData));
  return { isHeader: labels && (dataBelow || rest.length === 0), matches };
}

/** The table without the rows an editor chose to skip (`skipped` holds row indexes). */
export function withoutSkippedRows(table: CsvTable, skipped: ReadonlySet<number>): CsvTable {
  if (skipped.size === 0) return table;
  return {
    ...table,
    rows: table.rows.filter((_, index) => !skipped.has(index)),
    rowNumbers: table.rowNumbers.filter((_, index) => !skipped.has(index))
  };
}

/** The collection's title field when it is importable but not mapped to a column. */
export function unmappedTitleField(collection: CmsCollection, mapping: ImportMapping, columnCount: number): CmsField | null {
  const field = importableFields(collection).find((candidate) => candidate.key === collection.titleField);
  if (!field) return null;
  const index = Number(mapping[field.key] ?? IGNORE_COLUMN);
  return Number.isInteger(index) && index >= 0 && index < columnCount ? null : field;
}

/**
 * Reference fields' targets, keyed by field key: each target record's stored
 * value (usually its slug) mapped to its title. Only targets that loaded are
 * present, so a value is never called missing while its target is unknown.
 */
export type ImportReferenceIndexes = ReadonlyMap<string, ReadonlyMap<string, string>>;

function csvValue(field: CmsField, value: string): CmsRecordValue {
  if (field.cardinality === "multiple") return value;
  const text = value.trim();
  const normalized = text.toLowerCase();
  // Spreadsheets hold what people see: a choice's name, an email address, a phone number.
  if (field.type === "select" && !field.options.some((option) => option.value === text)) {
    return field.options.find(({ label }) => label.trim().toLowerCase() === normalized)?.value ?? value;
  }
  if (field.type === "link") {
    const type = /^[^\s@:/]+@[^\s@/]+\.[^\s@/]+$/.test(text) ? "email" : /^\+?[\d\s().-]+$/.test(text) && text.replace(/\D/g, "").length >= 5 ? "phone" : undefined;
    return type ? serializeLinkValue({ type, href: normalizeLinkHref(type, text), target: "_self" }) : value;
  }
  // "1,299.00" is a price. A plain number keeps its text, so that validation sees every digit.
  if (field.type === "number") return Number.isNaN(Number(text)) ? numberFromText(text) ?? value : value;
  if (field.type !== "boolean") return value;
  if (["true", "yes", "1"].includes(normalized)) return true;
  if (["false", "no", "0", ""].includes(normalized)) return false;
  // Preserve an invalid value so shared validation reports it instead of
  // silently treating misspelled “true” as false.
  return value;
}

function validateImportField(collection: CmsCollection, field: CmsField, value: CmsRecordValue, required: boolean): CmsRecordValue {
  // A restored custom form may have been retired and be absent from current site options.
  if (collection.id === "form-submissions" && field.key === "form" && typeof value === "string") {
    const form = value.trim();
    if (isCustomFormId(form)) return form;
  }
  return validateFieldValue(field, value, required);
}

/**
 * `existing` lists the collection's current records when known, so a unique
 * value (usually the slug) already in use is flagged on its row before import
 * instead of failing the whole request on the server. `references` does the
 * same for reference fields: a value that matches no record in the target
 * collection is flagged, with the right value suggested when the CSV used the
 * target's title instead.
 */
export type ImportPreviewOptions = {
  transfer?: ReferenceTransfer;
  /** Rewrites a cell before it's checked, by field key (a status code column to 301/302). */
  transforms?: Readonly<Record<string, (raw: string) => string>>;
  /**
   * Reference fields whose missing targets the import creates (a product's
   * category): a value matches a target's stored value or, ignoring case, its
   * title, and one that matches neither is kept to be created, not a problem.
   */
  createReferences?: readonly string[];
  /** Image fields keep a bare web address as it is, for the import to download (products). */
  imageLinks?: boolean;
  /** Extra checks on a whole row (an email's format), reported like any other problem. */
  checkRow?: (row: Record<string, CmsRecordValue>) => Array<{ field: string; message: string }>;
};

export function previewImport(
  table: CsvTable,
  collection: CmsCollection,
  mapping: ImportMapping,
  existing: CmsRecord[] = [],
  references?: ImportReferenceIndexes,
  options: ImportPreviewOptions = {}
): {
  rows: Array<Record<string, CmsRecordValue>>;
  issues: ImportIssue[];
  mappedFields: CmsField[];
  incompleteCount: number;
} {
  const fields = importableFields(collection);
  const publishable = hasPublishWorkflow(collection);
  const mappedFields = fields.filter((field) => {
    const index = Number(mapping[field.key] ?? IGNORE_COLUMN);
    return Number.isInteger(index) && index >= 0 && index < table.headers.length;
  });
  const issues: ImportIssue[] = [];
  let incompleteCount = 0;
  const uniqueValues = new Map<string, Map<string, number>>();
  const rows = table.rows.map((source, index) => {
    const rowNumber = table.rowNumbers[index] ?? index + 2;
    const row: Record<string, CmsRecordValue> = Object.fromEntries(fields.flatMap((field) => {
      const value = collection.createDefaults?.[field.key];
      return value === undefined ? [] : [[field.key, value]];
    }));
    for (const field of mappedFields) {
      const header = table.headers[Number(mapping[field.key])];
      const cell = source[header] ?? "";
      if (collection.id === "form-submissions" && field.key === "consent" && !cell.trim()) {
        row[field.key] = null;
        continue;
      }
      const transform = options.transforms?.[field.key];
      const raw = csvValue(field, transform && cell.trim() ? transform(cell) : cell);
      if (options.imageLinks && (field.type === "image" || field.type === "image-gallery") && typeof raw === "string" && /^https?:\/\//i.test(raw.trim())) {
        row[field.key] = raw.trim();
        // The import downloads over https only, as the API does.
        if (!/^https:\/\//i.test(raw.trim())) issues.push({ row: rowNumber, field: field.label, message: "Only https image links can be downloaded." });
        continue;
      }
      try {
        const input = options.transfer && field.type === "reference"
          ? transferValue(field, cell, options.transfer, references?.get(field.key))
          : raw;
        row[field.key] = validateImportField(collection, field, input, false);
      } catch (error) {
        row[field.key] = raw;
        issues.push({ row: rowNumber, field: field.label, message: error instanceof Error ? error.message : "Invalid value." });
        if (options.transfer && field.type === "reference") continue;
      }
      const targets = references?.get(field.key);
      let referencedValues: string[] = [];
      if (targets) {
        try {
          referencedValues = field.cardinality === "multiple"
            ? parseMultipleValue(row[field.key]).map(String)
            : [String(row[field.key] ?? "")];
        } catch { /* Malformed arrays were reported by shared validation above. */ }
      }
      if (targets && options.createReferences?.includes(field.key) && field.cardinality !== "multiple") {
        // Matched by stored value or title; anything else becomes a new target on import.
        const value = String(row[field.key] ?? "").trim();
        const byTitle = value && !targets.has(value) ? [...targets].find(([, title]) => title.trim().toLowerCase() === value.toLowerCase())?.[0] : undefined;
        if (byTitle) row[field.key] = byTitle;
        referencedValues = [];
      }
      for (const referenced of referencedValues.filter(value => value.trim())) {
        if (targets && !targets.has(referenced)) {
          const noun = field.label.toLowerCase();
          const byTitle = [...targets].find(([, title]) => title.trim().toLowerCase() === referenced.toLowerCase())?.[0];
          issues.push({
            row: rowNumber,
            field: field.label,
            message: byTitle
              ? `${field.label} “${referenced}” matches no ${noun} by its stored value. Use “${byTitle}”.`
              : `${field.label} “${referenced}” matches no ${noun}.`
          });
        }
      }
      if (field.unique === true || (field.type === "slug" && field.unique !== false)) {
        const value = String(row[field.key] ?? "").trim();
        if (!value) continue;
        const seen = uniqueValues.get(field.key) ?? new Map<string, number>();
        const priorRow = seen.get(value);
        if (existing.some((record) => String(uniqueFieldValue(field, record.values[field.key]) ?? "").trim() === value)) {
          issues.push({ row: rowNumber, field: field.label, message: `${field.label} “${value}” is already used by an existing record. Each value must be unique.` });
        } else if (priorRow !== undefined) {
          issues.push({ row: rowNumber, field: field.label, message: `${field.label} duplicates row ${priorRow}. Each value must be unique.` });
        } else {
          seen.set(value, rowNumber);
        }
        uniqueValues.set(field.key, seen);
      }
    }
    const missingRequired = fields.filter((field) => {
      if (!field.required) return false;
      try {
        validateImportField(collection, field, row[field.key] ?? defaultValueForField(field), true);
        return false;
      } catch (error) {
        if (!publishable && !issues.some((issue) => issue.row === rowNumber && issue.field === field.label)) {
          issues.push({ row: rowNumber, field: field.label, message: error instanceof Error ? error.message : "A required value is missing." });
        }
        return true;
      }
    });
    if (collection.id === "form-submissions" && isCustomFormId(row.form) && !parseSubmissionSnapshot(row.customFields)) {
      issues.push({ row: rowNumber, field: "Configured answers", message: "A custom form backup needs its original answer snapshot." });
    }
    if (publishable && missingRequired.length > 0) incompleteCount += 1;
    for (const problem of options.checkRow?.(row) ?? []) {
      if (!issues.some((issue) => issue.row === rowNumber && issue.field === problem.field)) issues.push({ row: rowNumber, ...problem });
    }
    return row;
  });
  return { rows, issues, mappedFields, incompleteCount };
}
