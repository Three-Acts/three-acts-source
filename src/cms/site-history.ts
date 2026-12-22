import type { ApiFetch } from "@three-acts/sdk/auth";
import { collectionRegistry } from "@three-acts/authoring/cms";
import type { CmsCollection, CmsRecord } from "./types";
import { hasPublishWorkflow, isReadOnlyField } from "./types";
import { versionChanges } from "./version-history";

/** What the live site held after one publish. */
export type PublishedVersion = { revision: string; publishedAt: string; actor: string | null; itemCount: number };
export type PublishedItem = { collection: string; id: string; values: CmsRecord["values"] };

export type SiteHistory = {
  versions: (offset: number, limit: number) => Promise<PublishedVersion[]>;
  items: (revision: string, offset: number, limit: number) => Promise<PublishedItem[]>;
  /** Restores one item as a draft. `expectedModifiedAt` is null for an item that has been deleted. */
  restore: (revision: string, item: Pick<PublishedItem, "collection" | "id">, expectedModifiedAt: string | null) => Promise<CmsRecord>;
};

export function restSiteHistory(apiFetch: ApiFetch): SiteHistory {
  const path = (query: Record<string, string | number>) =>
    `/cms/history?${new URLSearchParams(Object.entries(query).map(([key, value]) => [key, String(value)]))}` as const;
  const read = <Result>(query: Record<string, string | number>) => apiFetch<Result>(path(query), { cache: "no-store" });
  return {
    versions: async (offset, limit) => (await read<{ versions: PublishedVersion[] }>({ offset, limit })).versions,
    items: async (revision, offset, limit) => (await read<{ records: PublishedItem[] }>({ revision, offset, limit })).records,
    restore: (revision, { collection, id }, expectedModifiedAt) => apiFetch<CmsRecord>("/cms/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revision, collectionId: collection, recordId: id, confirm: true, expectedModifiedAt })
    })
  };
}

/**
 * The items that can be brought back, and how many can't because their
 * collection is gone. A version also holds redirects and files. The API never
 * restores those, so they aren't counted either way.
 */
export function restorableItems<Collection extends CmsCollection>(published: readonly PublishedItem[], collections: readonly Collection[]) {
  const listed = new Map(collections.map((collection) => [collection.id, collection]));
  const builtIn = new Map(collectionRegistry.map((collection) => [collection.id, collection]));
  const items: { item: PublishedItem; collection: Collection }[] = [];
  let skipped = 0;
  for (const item of published) {
    const collection = listed.get(item.collection);
    const known = collection ?? builtIn.get(item.collection);
    if (known && !hasPublishWorkflow(known)) continue;
    if (collection) items.push({ item, collection });
    else skipped += 1;
  }
  return { items, skipped };
}

export type ItemState = "deleted" | "changed" | "same";

/** How an item differs now from when it was published. Counters the site keeps itself don't count. */
export function itemState(collection: CmsCollection, item: PublishedItem, current: CmsRecord | undefined): ItemState {
  if (!current) return "deleted";
  const editable = { ...collection, fields: collection.fields.filter((field) => !isReadOnlyField(field)) };
  return versionChanges(editable, current.values, item.values).length ? "changed" : "same";
}
