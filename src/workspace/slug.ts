import type { CmsCollectionSummary, CmsRecord, CmsRecordValue } from "../cms/types";

/** "Getting the most out of Field!" → "getting-the-most-out-of-field". Diacritics folded, ASCII only. */
export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** One address segment: the rule article redirects use (`@three-acts/sdk/content`) and the API applies on publish. */
const SLUG_SEGMENT = /^[\p{L}\p{N}_~-][\p{L}\p{N}._~-]*$/u;

/** What stops a typed slug being published, in words for the slug field, or null. An empty slug is left to "required". */
export function slugProblem(value: string): string | null {
  if (!value || SLUG_SEGMENT.test(value)) return null;
  const found = /[^\p{L}\p{N}._~-]/u.exec(value)?.[0];
  const what = found === undefined ? "start with a dot" : `contain ${/\s/.test(found) ? "a space" : `“${found}”`}`;
  return `A slug can’t ${what}. Use letters, numbers and hyphens, or it can’t be published.`;
}

/** A usable version of a refused slug, keeping non-Latin letters; "" when nothing is left to suggest. */
export function cleanSlug(value: string): string {
  const cleaned = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/&/g, "-and-")
    .replace(/[^\p{L}\p{N}._~]+/gu, "-")
    .replace(/^[-.]+|-+$/g, "");
  return SLUG_SEGMENT.test(cleaned) ? cleaned : "";
}

function slugFieldOf(collection: CmsCollectionSummary) {
  return collection.fields.find((field) => field.type === "slug");
}

/**
 * Whether the record's slug still follows its title: the record has never
 * been live (a live URL must never move on its own), no other record points
 * at it (`inUse`: references are stored by slug), and the slug is empty or
 * exactly what the title would generate. Editing the slug by hand breaks the
 * link; clearing it (or matching the title again) restores it.
 */
export function isSlugLinked(collection: CmsCollectionSummary, record: CmsRecord, inUse = false): boolean {
  const titleKey = collection.titleField;
  const slugField = slugFieldOf(collection);
  if (!titleKey || !slugField || record.liveValues || inUse) return false;
  const slug = String(record.values[slugField.key] ?? "");
  return slug === "" || slug === slugify(String(record.values[titleKey] ?? ""));
}

/**
 * The slug change that goes with a title edit, or null. Registry-driven: the
 * collection's `titleField` drives its (first) slug field.
 */
export function linkedSlugUpdate(collection: CmsCollectionSummary, record: CmsRecord, fieldKey: string, nextValue: CmsRecordValue, inUse = false): { key: string; value: string } | null {
  if (fieldKey !== collection.titleField || !isSlugLinked(collection, record, inUse)) return null;
  const slugField = slugFieldOf(collection);
  if (!slugField) return null;
  const next = slugify(String(nextValue ?? ""));
  return next === String(record.values[slugField.key] ?? "") ? null : { key: slugField.key, value: next };
}
