import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { seedCollections } from "@three-acts/authoring/cms/seed";
import { mockCmsBackend } from "../src/cms/mock-adapter.ts";

// The mock adapter intentionally models browser latency through window.setTimeout.
Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: { setTimeout: globalThis.setTimeout.bind(globalThis) }
});

const { data } = mockCmsBackend;

describe("mock backend seed data", () => {
  it("serves every seed collection with the seed's record counts", async () => {
    const summaries = await data.listCollections();
    for (const summary of summaries) {
      const seeded = seedCollections[summary.id] ?? [];
      // The mock adds two answers to a form without a definition.
      assert.equal(summary.count, seeded.length + (summary.id === "form-submissions" ? 2 : 0), `${summary.id} count`);
      const queued = summary.mode === undefined || summary.mode === "editorial" ? seeded.filter((r) => r.publishStatus === "queued_to_publish").length : 0;
      assert.equal(summary.queuedCount, queued, `${summary.id} queuedCount`);
    }
    assert.ok(summaries.find((s) => s.id === "articles")!.queuedCount > 0, "the seed has queued articles");
  });

  it("searches, sorts and pages seed records", async () => {
    const result = await data.listRecords("products", { search: "supabase", sort: { key: "title", direction: "asc" }, limit: 1, offset: 0 });
    assert.ok(result.total >= 1);
    assert.equal(result.records.length, 1);
    assert.match(JSON.stringify(result.records[0].values).toLowerCase(), /supabase/);
  });

  it("does not let edits leak into the shared seed", async () => {
    const original = await data.getRecord("faqs", seedCollections.faqs[0].id);
    await data.saveRecord("faqs", { ...original, values: { ...original.values, question: "changed" } });
    assert.notEqual(seedCollections.faqs[0].values.question, "changed");
  });
});

describe("mock backend publish model", () => {
  it("turns an edited published record into a draft that keeps the live snapshot", async () => {
    const original = await data.getRecord("articles", "article-afternoon-launch");
    assert.equal(original.publishStatus, "published");
    const liveTitle = original.liveValues?.title;

    const saved = await data.saveRecord("articles", { ...original, values: { ...original.values, title: "Dialling in, revised" } });
    assert.equal(saved.publishStatus, "draft");
    assert.equal(saved.liveValues?.title, liveTitle);

    // Reverting to the snapshot's values makes it published again.
    const reverted = await data.saveRecord("articles", { ...saved, values: { ...saved.values, title: liveTitle } });
    assert.equal(reverted.publishStatus, "published");
  });

  it("never lets a client set published or liveValues directly", async () => {
    const draft = (seedCollections.articles.find((r) => r.publishStatus === "draft" && !r.liveValues))!;
    const original = await data.getRecord("articles", draft.id);
    const saved = await data.saveRecord("articles", { ...original, publishStatus: "published", liveValues: { ...original.values } });
    assert.equal(saved.publishStatus, "draft");
    assert.equal(saved.liveValues, null);
  });

  it("promotes queued values into the live snapshot on publish", async () => {
    const original = await data.getRecord("articles", "article-registry-source-of-truth");
    const queued = await data.saveRecord("articles", { ...original, publishStatus: "queued_to_publish", values: { ...original.values, title: "Registry, revisited" } });
    assert.equal(queued.publishStatus, "queued_to_publish");
    assert.notEqual(queued.liveValues?.title, "Registry, revisited");

    const before = (await data.listCollections()).find((s) => s.id === "articles")!.queuedCount;
    const { published } = await data.publishQueued("articles");
    assert.equal(published, before);

    const promoted = await data.getRecord("articles", "article-registry-source-of-truth");
    assert.equal(promoted.publishStatus, "published");
    assert.deepEqual(promoted.liveValues, promoted.values);
    assert.equal((await data.listCollections()).find((s) => s.id === "articles")!.queuedCount, 0);
  });

  it("clears the live snapshot when a record is unpublished", async () => {
    const [unpublished] = await data.setPublishStatus("articles", ["article-afternoon-launch"], "not_published");
    assert.equal(unpublished.publishStatus, "not_published");
    assert.equal(unpublished.liveValues, null);
  });

  it("leaves data collections without a publish workflow untouched", async () => {
    const order = (await data.listRecords("orders", { limit: 1 })).records[0];
    const saved = await data.saveRecord("orders", { ...order, publishStatus: "queued_to_publish", values: { ...order.values, notes: "Left at reception." } });
    assert.equal(saved.publishStatus, "not_published");
    assert.equal(saved.liveValues, null);
  });
});

describe("publishing a selected item", () => {
  it("can stage then publish one saved page while another page stays queued", async () => {
    const collectionId = "page-settings";
    const { records } = await data.listRecords(collectionId);
    const [page, another] = records.filter(row => row.publishStatus === "published");
    const draft = await data.saveRecord(collectionId, { ...page, values: { ...page.values, metaTitle: "New metadata" } });
    const [queued] = await data.setPublishStatus(collectionId, [another.id], "queued_to_publish");
    const review = { collectionId, id: draft.id, modifiedAt: draft.modifiedAt };
    await assert.rejects(data.publishQueued(undefined, [review], "production", "wrong", "selected"), /setup/);
    await assert.rejects(data.publishQueued(undefined, [{ ...review, modifiedAt: "old" }], "production", undefined, "selected"), /queue changed/);
    assert.deepEqual(await data.publishQueued(undefined, [review], "staging", undefined, "selected"), { published: 1 });
    assert.deepEqual(await data.getRecord(collectionId, draft.id), draft);
    assert.deepEqual(await data.publishQueued(undefined, [review], "production", undefined, "selected"), { published: 1 });
    assert.equal((await data.getRecord(collectionId, draft.id)).liveValues?.metaTitle, "New metadata");
    assert.deepEqual(await data.getRecord(collectionId, another.id), queued);
    await assert.rejects(data.publishQueued(undefined, [review], "production", undefined, "selected"), /queue changed/);
  });
});

it("refuses the full queue when a referenced author is only a draft", async () => {
  const author = await data.createRecord("authors", { name: "New author", slug: "draft-byline", bio: "Pending draft" });
  await data.setPublishStatus("authors", [author.id], "draft");
  const { records } = await data.listRecords("articles");
  const item = records.find(row => row.publishStatus === "published")!;
  const queued = await data.saveRecord("articles", {
    ...item, publishStatus: "queued_to_publish", values: { ...item.values, author: author.values.slug }
  });
  const reviewed = [{ collectionId: "articles", id: queued.id, modifiedAt: queued.modifiedAt }];
  await assert.rejects(data.publishQueued("articles", reviewed, "production"), /Publish the referenced item/);
  assert.deepEqual(await data.getRecord("articles", queued.id), queued);
});
