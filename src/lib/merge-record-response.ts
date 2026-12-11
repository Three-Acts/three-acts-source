import type { CmsRecord, CmsRecordValue } from "../cms/types";

/** Merge an authoritative response without overwriting edits made in flight. */
export function mergeRecordResponse(start: CmsRecord, current: CmsRecord, saved: CmsRecord, options: { preserveConcurrentStatus?: boolean } = {}): CmsRecord {
  const values: Record<string, CmsRecordValue> = { ...saved.values };
  for (const key of new Set([...Object.keys(start.values), ...Object.keys(current.values)])) {
    if (current.values[key] !== start.values[key]) values[key] = current.values[key];
  }
  return {
    ...saved,
    publishStatus: options.preserveConcurrentStatus === false || current.publishStatus === start.publishStatus ? saved.publishStatus : current.publishStatus,
    values
  };
}
