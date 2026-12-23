import { isCustomCollection } from "./field-keys";
import { parseFileValue, parseImageValue, parseLinkValue, parseVideoValue, type CmsCollectionSummary, type CmsField, type CmsRecordValue, type LinkField, type ListColumn } from "../cms/types";

// Display formatting for record-table cells. Pure, so the table reads the
// same values the tests pin down. Values that don't parse are shown as
// stored rather than hidden: imported data can hold anything.

function toNumber(value: CmsRecordValue): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** `1546` → "1,546". */
export function formatCellNumber(value: CmsRecordValue): string {
  const number = toNumber(value);
  if (number === null) {
    return value === null || value === undefined ? "" : String(value);
  }
  return new Intl.NumberFormat("en").format(number);
}

/**
 * `1878.3` with "USD" → "$1,878.30"; with "ZAR" → "ZAR 1,878.30". Without a
 * usable currency code the amount keeps two decimals and no symbol, rather
 * than guess one.
 */
export function formatCellMoney(value: CmsRecordValue, currency: CmsRecordValue): string {
  const number = toNumber(value);
  if (number === null) {
    return value === null || value === undefined ? "" : String(value);
  }
  const code = typeof currency === "string" ? currency.trim().toUpperCase() : "";
  if (/^[A-Z]{3}$/.test(code)) {
    try {
      return new Intl.NumberFormat("en", { style: "currency", currency: code }).format(number);
    } catch {
      // Not a currency Intl knows; fall through to a plain amount.
    }
  }
  return new Intl.NumberFormat("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(number);
}

/** A select field's stored value as its option label ("low_stock" → "Low stock"); unknown values stay as stored. */
export function selectOptionLabel(field: CmsField | undefined, value: CmsRecordValue): string {
  const raw = value === null || value === undefined ? "" : String(value);
  if (field?.type !== "select") {
    return raw;
  }
  return field.options.find((option) => option.value === raw)?.label ?? raw;
}

/** A stored path as the site serves it: `old-page` → `/old-page`. Full URLs and empty values pass through. */
export function sitePath(value: string): string {
  const path = value.trim();
  if (!path || path.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(path)) return path;
  return `/${path}`;
}

/** Where a link goes, as a person would say it: a page's name, a file's name, or the bare address. */
export function linkLabel(raw: CmsRecordValue, field: LinkField): string {
  const link = parseLinkValue(raw);
  if (!link) return String(raw ?? "");
  if (link.type === "page") return field.pages?.find((page) => page.id === link.destinationId || page.href === link.href)?.label ?? link.href;
  if (link.type === "file") return link.fileName ?? link.href;
  return link.href.replace(/^(https?:\/\/(www\.)?|mailto:|tel:)/i, "").replace(/\/$/, "");
}

/** An imported value as the person wrote it, not as it's stored: a file's address, a link's destination, a choice's name. */
export function importedText(field: CmsField, value: string): string {
  switch (field.type) {
    case "image": return parseImageValue(value)?.src ?? value;
    case "file": return parseFileValue(value)?.src ?? value;
    case "video": return parseVideoValue(value)?.src ?? value;
    case "link": return linkLabel(value, field);
    case "select": return selectOptionLabel(field, value);
    default: return value;
  }
}

const columnTypes: Partial<Record<CmsField["type"], ListColumn["valueType"]>> = { boolean: "boolean", datetime: "datetime", number: "number" };

/**
 * The API lists every custom collection by name, status and date alone. The
 * table adds its first two fields that fit on a line, so items can be told apart.
 * Orders keep to who ordered, how it stands and the total; the date is inside.
 */
export function tableColumns({ id, fields, listColumns }: Pick<CmsCollectionSummary, "id" | "fields" | "listColumns">): ListColumn[] {
  // Forms lists one form at a time.
  if (id === "form-submissions") return listColumns.filter(({ key }) => key !== "form");
  if (id === "orders") return listColumns.filter(({ key }) => key !== "placedAt");
  if (!isCustomCollection(id)) return listColumns;
  const listed = new Set(["title", "slug", ...listColumns.map(({ key }) => key)]);
  const extra = fields.filter(({ key, type, cardinality }) => !listed.has(key) && type !== "textarea" && cardinality !== "multiple").slice(0, 2);
  const [title, ...rest] = listColumns;
  return [title, ...extra.map(({ key, label, type }): ListColumn => ({ key, label, ...(columnTypes[type] ? { valueType: columnTypes[type] } : {}) })), ...rest];
}
