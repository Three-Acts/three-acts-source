import type { CmsCollection, CmsCollectionSummary, CmsRecord, CmsRecordValue, CollectionMode } from "../cms/types";
import { canCreateRecords, recordSourceFor } from "../cms/types";

export function getRecordTitle(collection: CmsCollectionSummary, record: CmsRecord) {
  const titleKey = collection.titleField ?? "name";
  // A brand-new or imported record can have an empty title; show a readable
  // placeholder rather than a blank cell or a raw UUID.
  const fallback = record.values.name || record.values.title || "Untitled";

  return String(record.values[titleKey] || fallback);
}

export function getCollectionMode(collection: CmsCollection): CollectionMode {
  return collection.mode ?? "editorial";
}

/** Editors can change field values, create records, and import. */
export function isEditable(collection: CmsCollection) {
  return getCollectionMode(collection) !== "readonly";
}

/** Records carry a Publish Status and publish controls. */
export function hasPublishWorkflow(collection: CmsCollection) {
  return getCollectionMode(collection) === "editorial";
}

/** Whether editors may create or import records in this collection (New / Import / Duplicate). False for site-sourced collections. */
export function canCreate(collection: CmsCollection): boolean {
  return canCreateRecords(collection);
}

/** Where this collection's records come from — see `RecordSource`. */
export function recordSource(collection: CmsCollection) {
  return recordSourceFor(collection);
}

/**
 * Explains where a collection's records come from, for the empty state and
 * toolbar copy of a collection editors can't create records in — the
 * registry's `sourceDescription`, or a generic sentence from the label.
 * `null` for an editor-created collection: there's nothing to explain.
 */
export function sourceDescription(collection: CmsCollection): string | null {
  if (recordSourceFor(collection) !== "site") {
    return null;
  }

  return collection.sourceDescription ?? `${collection.label} are created by the site, not in the CMS.`;
}

/**
 * Initial values seeded when an editor creates a record, from the registry's
 * `createDefaults` — e.g. a product review added in the CMS defaults to
 * "manual" so it reads apart from ones the site's review flow submits. Only
 * keys that are actually fields on the collection are applied, so a registry
 * change can't silently seed an unknown key.
 */
export function createDefaultsFor(collection: CmsCollection): Record<string, CmsRecordValue> {
  const defaults = collection.createDefaults;

  if (!defaults) {
    return {};
  }

  const fieldKeys = new Set(collection.fields.map((field) => field.key));
  return Object.fromEntries(Object.entries(defaults).filter(([key]) => fieldKeys.has(key)));
}
