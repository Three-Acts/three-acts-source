import assert from "node:assert/strict";
import { test } from "node:test";
import type { CmsCollectionSummary, CmsRecord } from "../src/cms/types";
import { destinationUrl, loadQueuedChanges } from "../src/components/workspace/publish-review-data";

const articles: CmsCollectionSummary = {
  id: "articles", label: "Articles", tableName: "articles", titleField: "title",
  fields: [], listColumns: [], count: 3, queuedCount: 2
};
const row = (id: string, day: number, publishStatus: CmsRecord["publishStatus"] = "queued_to_publish"): CmsRecord => ({
  id, publishStatus, values: { title: id },
  createdAt: "2026-01-01T00:00:00Z", modifiedAt: `2026-01-0${day}T00:00:00Z`
});

test("queue combines collections by recency and keeps their original identities and page names", async () => {
  const offsets: number[] = [];
  const articlesByOffset = [row("a", 1), row("b", 4, "draft"), row("c", 3)];
  const changes = await loadQueuedChanges({
    listCollections: async () => [
      articles,
      { ...articles, id: "empty", queuedCount: 0 },
      { ...articles, id: "page-settings", titleField: "pageName", count: 1, queuedCount: 1 }
    ],
    listRecords: async (collectionId, options) => {
      if (collectionId === "page-settings") {
        const page = { ...row("a", 2), values: { pageName: "Home", pagePath: "/", metaTitle: "Marketing headline" } };
        return { records: [page], total: 1 };
      }
      assert.equal(collectionId, "articles");
      assert.equal(options?.publishStatus, "queued_to_publish");
      const offset = options?.offset ?? 0;
      offsets.push(offset);
      // Simulate a backend that caps each page and ignores status filters.
      return { records: articlesByOffset.slice(offset, offset + 1), total: articlesByOffset.length };
    }
  }, new AbortController().signal);
  assert.deepEqual(offsets, [0, 1, 2]);
  assert.deepEqual(changes.map(({ collection, title, id }) => [collection.id, title, id]), [
    ["articles", "c", "c"], ["page-settings", "Home", "a"], ["articles", "a", "a"]
  ]);
  assert.equal(changes[0].modifiedAt, "2026-01-03T00:00:00Z");
});

test("incomplete or duplicated rows cannot be confirmed as a complete review", async () => {
  for (const records of [[], [row("a", 1)], [row("a", 1), row("a", 2)]]) {
    await assert.rejects(loadQueuedChanges({
      listCollections: async () => [articles],
      listRecords: async () => ({ records, total: records.length })
    }, new AbortController().signal), /queue changed/);
  }
});

test("a changed slug stays with the reviewed article and distinguishes an opted-in redirect", async () => {
  const records = ["old", "other"].map((slug, index) => ({
    ...row(slug, 2 - index),
    liveValues: { slug },
    values: { title: slug, slug: slug + "-new", previousSlugs: index ? "" : JSON.stringify([slug]) }
  }));
  const changes = await loadQueuedChanges({
    listCollections: async () => [articles], listRecords: async () => ({ records, total: 2 })
  }, new AbortController().signal);
  assert.deepEqual(changes.map(({ addressChange }) => addressChange), [
    { from: "/blog/old", to: "/blog/old-new", redirect: true },
    { from: "/blog/other", to: "/blog/other-new", redirect: false }
  ]);
});

test("destination links accept secure site URLs and local playground addresses", () => {
  assert.equal(destinationUrl("https://shop.vercel.app"), "https://shop.vercel.app/");
  assert.equal(destinationUrl("http://127.0.0.1:4371"), "http://127.0.0.1:4371/");
  for (const value of [undefined, "", "/relative", "javascript:alert(1)", "http://shop.example", "https://who@shop.example"]) {
    assert.equal(destinationUrl(value), undefined);
  }
});

test("image-only replacement queues show the asset name and exact reviewed version", async () => {
  const media = { ...articles, id: "media-library", mode: "data" as const, titleField: "assetName", queuedCount: 1 };
  const item = { ...row("image", 2), values: { assetName: "Hero.webp" } };
  const changes = await loadQueuedChanges({
    listCollections: async () => [media, { ...media, id: "other-data" }],
    listRecords: async (id, options) => {
      assert.equal(id, media.id);
      assert.equal(options?.publishStatus, "queued_to_publish");
      return { records: [item], total: 1 };
    }
  }, new AbortController().signal);
  assert.deepEqual(changes, [{ collection: media, id: item.id, modifiedAt: item.modifiedAt, title: "Hero.webp" }]);
});
