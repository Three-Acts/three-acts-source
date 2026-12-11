import type { CmsCollectionSummary, CmsField, CmsRecord, CmsRecordValue, PublishStatus } from "../cms/types";
import { getRecordTitle } from "./records";

export type RecordStatusFilter = "all" | PublishStatus;
export type RecordSort = "modified-desc" | "name-asc" | "name-desc" | "created-desc";

/** Only records whose `key` field holds `value`, e.g. form submissions from one form. */
export type RecordFieldFilter = { key: string; value: string };

export type RecordQuery = {
  search: string;
  status: RecordStatusFilter;
  sort: RecordSort;
  field?: RecordFieldFilter | null;
};

export const defaultRecordQuery: RecordQuery = {
  search: "",
  status: "all",
  sort: "modified-desc"
};

const titleCollator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** The name a reference value is shown as (e.g. an author slug → "Maya Rosenberg"), or null when unknown. */
export type ReferenceLabelResolver = (field: CmsField, value: CmsRecordValue) => string | null;

function recordMatchesSearch(collection: CmsCollectionSummary, record: CmsRecord, query: string, resolveReference?: ReferenceLabelResolver): boolean {
  if (!query || getRecordTitle(collection, record).toLowerCase().includes(query)) {
    return true;
  }

  // Search what the table shows: a reference matches by its label too.
  if (resolveReference) {
    for (const field of collection.fields) {
      if (!("reference" in field) || !field.reference) continue;
      const label = resolveReference(field, record.values[field.key]);
      if (label && label.toLowerCase().includes(query)) return true;
    }
  }

  // Search each field independently. A query must not span unrelated fields,
  // and boolean flags must not make "true" match nearly every item.
  return Object.values(record.values).some((value) =>
    typeof value !== "boolean" && value !== null && value !== undefined && String(value).toLowerCase().includes(query)
  );
}

function timestamp(value: string): number {
  const parsed = Date.parse(value);
  // Legacy or imported items may lack valid dates. Keep them at the end of a
  // newest-first view rather than allowing NaN to corrupt the comparator.
  return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
}

/** A provider-independent view over records; never changes the input array. */
export function queryRecords(collection: CmsCollectionSummary, records: readonly CmsRecord[], query: RecordQuery, resolveReference?: ReferenceLabelResolver): CmsRecord[] {
  const search = query.search.trim().toLowerCase();
  const field = query.field;
  const matches = records.filter((record) =>
    (query.status === "all" || record.publishStatus === query.status) &&
    (!field || String(record.values[field.key] ?? "") === field.value) &&
    recordMatchesSearch(collection, record, search, resolveReference)
  );

  // ECMAScript's stable sort retains the source order when values are equal.
  // This avoids rows jumping unexpectedly when an editor changes the view.
  return matches.sort((left, right) => {
    if (query.sort === "name-asc" || query.sort === "name-desc") {
      const result = titleCollator.compare(getRecordTitle(collection, left), getRecordTitle(collection, right));
      return query.sort === "name-desc" ? -result : result;
    }

    const key = query.sort === "created-desc" ? "createdAt" : "modifiedAt";
    const leftTime = timestamp(left[key]);
    const rightTime = timestamp(right[key]);
    return leftTime === rightTime ? 0 : leftTime > rightTime ? -1 : 1;
  });
}
