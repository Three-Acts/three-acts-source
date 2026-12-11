import type { CmsField, CmsRecordValue } from "../cms/types";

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
