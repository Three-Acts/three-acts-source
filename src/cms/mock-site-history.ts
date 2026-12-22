import { CmsError } from "./types";
import type { CmsDataAdapter, CmsRecord } from "./types";
import type { PublishedItem, PublishedVersion, SiteHistory } from "./site-history";

type Checkpoint = Omit<PublishedVersion, "itemCount"> & { items: PublishedItem[] };
type Data = Pick<CmsDataAdapter, "createRecord" | "getRecord" | "saveRecord">;

/** The live site after each publish, newest first, with the API's own refusals. */
export function createMockSiteHistory(live: () => PublishedItem[], data: Data, editorial: (collectionId: string) => boolean) {
  const checkpoints: Checkpoint[] = [];

  function capture(actor: string | null = null, publishedAt = new Date().toISOString(), items = live()) {
    checkpoints.unshift({ revision: crypto.randomUUID(), publishedAt, actor, items: structuredClone(items) });
  }

  function find(revision: string) {
    const checkpoint = checkpoints.find((entry) => entry.revision === revision);
    if (!checkpoint) throw new CmsError("not_found", "Version unavailable");
    return checkpoint;
  }

  const client: SiteHistory = {
    async versions(offset, limit) {
      return checkpoints.slice(offset, offset + limit).map(({ items, ...version }) => ({ ...version, itemCount: items.length }));
    },
    async items(revision, offset, limit) {
      return structuredClone(find(revision).items.slice(offset, offset + limit));
    },
    async restore(revision, { collection, id }, expectedModifiedAt) {
      if (!editorial(collection)) throw new CmsError("validation", "Restore only to an existing editorial collection.");
      const item = find(revision).items.find((entry) => entry.collection === collection && entry.id === id);
      if (!item) throw new CmsError("not_found", "Item not found in this publication.");
      const existing: CmsRecord | null = await data.getRecord(collection, id).catch(() => null);
      if (expectedModifiedAt === null && !existing) return data.createRecord(collection, item.values);
      if (!existing || existing.modifiedAt !== expectedModifiedAt) throw new CmsError("conflict", "Reload the current item before restoring.");
      return data.saveRecord(collection, { ...existing, values: { ...existing.values, ...item.values }, publishStatus: "draft" }, { expectedModifiedAt });
    }
  };

  return { capture, client };
}
