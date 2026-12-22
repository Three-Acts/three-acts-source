import type { ApiFetch } from "@three-acts/sdk/auth";
import { cmsApiPaths, defaultValueForField, hasPublishWorkflow } from "./types";
import type { CmsCollection, CmsRecord } from "./types";

export type RecordVersion = {
  id: string;
  createdAt: string;
  /** Only editable fields that the server can restore for this viewer. */
  values: CmsRecord["values"];
};

export type VersionPage = { versions: RecordVersion[]; hasMore: boolean };
export type VersionHistory = {
  list: (collectionId: string, recordId: string, offset: number, signal?: AbortSignal) => Promise<VersionPage>;
  restore: (collectionId: string, recordId: string, versionId: string, expectedModifiedAt: string) => Promise<CmsRecord>;
};

export function hasVersionHistory(collection: CmsCollection & { versionHistory?: boolean }) {
  if (collection.versionHistory === false) return false;
  return hasPublishWorkflow(collection) || collection.id === "discount-codes" || collection.id === "redirect-rules";
}

export function versionChanges(collection: CmsCollection, current: CmsRecord["values"], previous: CmsRecord["values"]) {
  return collection.fields.filter(field =>
    Object.hasOwn(previous, field.key) && (current[field.key] ?? defaultValueForField(field)) !== previous[field.key]
  );
}

export function restVersionHistory(apiFetch: ApiFetch): VersionHistory {
  const path = (collectionId: string, id: string) => `${cmsApiPaths.record(collectionId, id)}/history` as const;
  return {
    list: (collectionId, id, offset, signal) =>
      apiFetch<VersionPage>(`${path(collectionId, id)}?offset=${offset}`, { signal, cache: "no-store" }),
    async restore(collectionId, id, versionId, expectedModifiedAt) {
      const { record } = await apiFetch<{ record: CmsRecord }>(path(collectionId, id), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ versionId, expectedModifiedAt })
      });
      return record;
    }
  };
}
