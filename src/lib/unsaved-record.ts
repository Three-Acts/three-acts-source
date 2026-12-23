import type { CmsCollection, CmsRecord, CmsRecordValue } from "../cms/types";
import { isReadOnlyField } from "../cms/types";

/** Stands in for a record that exists only on screen. It's never sent to the API. */
export const UNSAVED_ID = "unsaved";

export const isUnsaved = (record: Pick<CmsRecord, "id"> | null | undefined) => record?.id === UNSAVED_ID;

/** What a new record would hold, so its settings can be read and edited before anything is stored. */
export function unsavedRecord(collection: CmsCollection, known: Record<string, CmsRecordValue> = {}): CmsRecord {
  const values: Record<string, CmsRecordValue> = {};
  for (const field of collection.fields) {
    values[field.key] = known[field.key] ?? collection.createDefaults?.[field.key] ?? (field.type === "boolean" ? false : field.type === "number" ? null : "");
  }
  return { id: UNSAVED_ID, publishStatus: "not_published", createdAt: "", modifiedAt: "", values, liveValues: null };
}

/**
 * The values to create it with. Only what's known or was changed: the API adds
 * its own defaults, and refuses fields this person can't set.
 */
export function valuesToCreate(collection: CmsCollection, draft: CmsRecord): Record<string, CmsRecordValue> {
  const untouched = unsavedRecord(collection).values;
  return Object.fromEntries(collection.fields
    .filter((field) => !isReadOnlyField(field) && draft.values[field.key] !== undefined && draft.values[field.key] !== untouched[field.key])
    .map(({ key }) => [key, draft.values[key]]));
}
