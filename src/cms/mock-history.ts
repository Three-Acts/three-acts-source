import { CmsError, defaultValueForField, hasPublishWorkflow, isReadOnlyField } from "./types";
import type { CmsCollection, CmsDataAdapter, CmsRecord } from "./types";
import { hasVersionHistory, versionChanges, type RecordVersion, type VersionHistory } from "./version-history";
import { isManagedPath } from "./slug-redirect";

const protectedKeys: Record<string, string[]> = {
  products: ["inventory", "availability"],
  "discount-codes": ["timesUsed"],
  "redirect-rules": ["hits", "lastHitAt"],
  "page-settings": ["pagePath"]
};

const recordKey = (collectionId: string, recordId: string) => JSON.stringify([collectionId, recordId]);

/** Mirrors server snapshots for the tab-local sample records. Never save operational counters. */
export function createMockHistory(
  collectionFor: (id: string) => CmsCollection,
  data: Pick<CmsDataAdapter, "getRecord" | "saveRecord">,
  checkAssets: (values: CmsRecord["values"], previous: CmsRecord["values"]) => void
) {
  const history = new Map<string, RecordVersion[]>();

  function capture(collection: CmsCollection, before: CmsRecord, after: CmsRecord) {
    if (!hasVersionHistory(collection)) return;
    const values = Object.fromEntries(collection.fields
      .filter(field => !isReadOnlyField(field) && !protectedKeys[collection.id]?.includes(field.key) &&
        !isManagedPath(collection.id, before.values.ruleId, field.key))
      .map(field => [field.key, before.values[field.key] ?? defaultValueForField(field)]));
    if (!versionChanges(collection, after.values, values).length) return;
    const key = recordKey(collection.id, before.id);
    const versions = history.get(key) ?? [];
    versions.unshift({ id: crypto.randomUUID(), createdAt: before.modifiedAt, values });
    history.set(key, versions);
  }

  function forget(collectionId: string, id: string) {
    history.delete(recordKey(collectionId, id));
  }

  const client: VersionHistory = {
    async list(collectionId, id, offset) {
      await data.getRecord(collectionId, id);
      const versions = history.get(recordKey(collectionId, id)) ?? [];
      return { versions: structuredClone(versions.slice(offset, offset + 20)), hasMore: versions.length > offset + 20 };
    },
    async restore(collectionId, id, versionId, expectedModifiedAt) {
      const current = await data.getRecord(collectionId, id);
      if (current.modifiedAt !== expectedModifiedAt) throw new CmsError("conflict", "This record has changed.");
      const entry = history.get(recordKey(collectionId, id))?.find(item => item.id === versionId);
      if (!entry) throw new CmsError("not_found", "This version is no longer available.");
      const collection = collectionFor(collectionId);
      if (!versionChanges(collection, current.values, entry.values).length) return current;
      const values = { ...current.values, ...entry.values };
      checkAssets(entry.values, current.values);
      const publishStatus = hasPublishWorkflow(collection) ? "draft" : current.publishStatus;
      return data.saveRecord(collectionId, { ...current, publishStatus, values }, { expectedModifiedAt });
    }
  };

  return { capture, forget, client };
}
