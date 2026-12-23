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

/** The longest slug a website can build: each page is a folder, and a folder name ends at 255 bytes. */
const MAX_SLUG_BYTES = 255;
const slugBytes = (slug: string) => new TextEncoder().encode(slug).length;

/**
 * What stops a typed slug being published, in words for the slug field, or
 * null. The same rule the API applies on publish (`validateSlugSegment`), so
 * change them together. An empty slug is left to "required".
 */
export function slugProblem(slug: string, liveSlug?: unknown): string | null {
  if (!slug) return null;
  const breaksBuild = slug === "." || slug === ".." || /[^/]\/+[^/]/.test(slug) || slugBytes(slug) > MAX_SLUG_BYTES;
  // An address that is already live and builds stays saveable until it changes.
  if (!breaksBuild && liveSlug === slug) return null;
  if (slugBytes(slug) > MAX_SLUG_BYTES) return "This slug is too long for a web address. Make it shorter, or it can’t be published.";
  const found = /[/\\?#%\p{Cc}]/u.exec(slug)?.[0];
  if (!breaksBuild && !found) return null;
  const what = found === undefined ? "be “.” or “..”" : `contain ${/\p{Cc}/u.test(found) ? "a line break or tab" : `“${found}”`}`;
  return `A slug can’t ${what}. Use letters, numbers and hyphens, or it can’t be published.`;
}

/** A tidy version of a refused slug, keeping every script's letters and marks; "" when there is nothing to suggest. */
export function cleanSlug(value: string): string {
  const cleaned = value
    .normalize("NFC")
    .toLowerCase()
    .replace(/&/g, "-and-")
    // Joiners (U+200C, U+200D) are part of how some words are spelled.
    .replace(/[^\p{L}\p{M}\p{N}\p{Join_Control}._~]+/gu, "-")
    .replace(/^[-.]+|-+$/g, "");
  return slugProblem(cleaned) ? "" : cleaned;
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
