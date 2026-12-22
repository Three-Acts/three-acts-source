import type { CmsCollectionSummary, CmsDataAdapter, ReviewedRecord } from "../../cms/types";
import { previousArticleSlugs } from "@three-acts/sdk/content";
import { getRecordTitle, hasPublishWorkflow } from "../../lib/records";

export type PublishChange = {
  addressChange?: { from: string; to: string; redirect: boolean };
  collection: CmsCollectionSummary;
  title: string;
  id: string;
  modifiedAt: string;
};

/** Never send expanded collection settings, titles or unsaved field data to the publisher. */
export function reviewedVersions(changes: PublishChange[]): ReviewedRecord[] {
  return changes.map(({ collection, id, modifiedAt }) => ({ collectionId: collection.id, id, modifiedAt }));
}

export function destinationUrl(value?: string): string | undefined {
  if (!value) return;
  try {
    const url = new URL(value);
    const local = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if ((url.protocol === "https:" || local) && !url.username && !url.password) return url.href;
  } catch {
    // Unconfigured or malformed links cannot be opened or selected.
  }
}

/** Some adapters ignore status filters. Advance by actual rows read, including unqueued ones. */
export async function loadQueuedChanges(data: Pick<CmsDataAdapter, "listCollections" | "listRecords">, signal: AbortSignal) {
  const collections = await data.listCollections();
  const queued = collections.filter((collection) => (hasPublishWorkflow(collection) || collection.id === "media-library") && collection.queuedCount > 0);
  const changes = await Promise.all(queued.map(async (collection) => {
    const rows = new Map<string, PublishChange>();
    const changed = new Error("The queue changed while it was loading. Try again.");
    let offset = 0;
    let total: number | undefined;
    do {
      signal.throwIfAborted();
      const page = await data.listRecords(collection.id, { publishStatus: "queued_to_publish", offset, limit: 100 });
      total ??= page.total;
      if (total !== page.total || !page.records.length) throw changed;
      for (const record of page.records) {
        if (record.publishStatus !== "queued_to_publish") continue;
        if (rows.has(record.id)) throw changed;
        const from = collection.id === "articles" ? String(record.liveValues?.slug ?? "").trim() : "";
        const to = String(record.values.slug ?? "").trim();
        rows.set(record.id, {
          ...(from && to && from !== to ? {
            addressChange: { from: "/blog/" + from, to: "/blog/" + to, redirect: previousArticleSlugs(record.values.previousSlugs).includes(from) }
          } : {}),
          collection,
          title: getRecordTitle(collection, record),
          id: record.id,
          modifiedAt: record.modifiedAt
        });
      }
      offset += page.records.length;
    } while (offset < total && rows.size < collection.queuedCount);
    if (rows.size !== collection.queuedCount) throw changed;
    return [...rows.values()];
  }));
  return changes.flat().sort((a, b) => Date.parse(b.modifiedAt) - Date.parse(a.modifiedAt));
}
