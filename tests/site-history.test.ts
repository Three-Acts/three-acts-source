import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiRequestError } from "@three-acts/sdk";
import { mockCmsBackend, mockSiteHistory } from "../src/cms/mock-adapter.ts";
import { itemState, restorableItems, restSiteHistory } from "../src/cms/site-history.ts";
import { contentFailure, historyFailure, notOnThisSite, restoreFailure } from "../src/components/site-content/content-errors.ts";

Object.assign(globalThis, { window: globalThis });
const { data } = mockCmsBackend;
const all = async (revision: string, count: number) => mockSiteHistory.items(revision, 0, count);

test("an item is restored as a draft, and a deleted one comes back as a new item", async () => {
  const versions = await mockSiteHistory.versions(0, 25);
  assert.equal(versions.length, 2);
  assert.ok(versions[0].publishedAt > versions[1].publishedAt);
  const { revision, itemCount } = versions[1];
  const items = await all(revision, itemCount);
  const collections = await data.listCollections();
  const find = (id: string) => collections.find((collection) => collection.id === id)!;

  const article = items.find(({ collection }) => collection === "articles")!;
  const current = await data.getRecord("articles", article.id);
  assert.equal(itemState(find("articles"), article, current), "changed");
  await assert.rejects(mockSiteHistory.restore(revision, article, "stale"), { code: "conflict" });
  await assert.rejects(mockSiteHistory.restore(revision, article, null), { code: "conflict" });
  const restored = await mockSiteHistory.restore(revision, article, current.modifiedAt);
  assert.equal(restored.publishStatus, "draft");
  assert.equal(restored.values.title, article.values.title);
  assert.equal(itemState(find("articles"), article, restored), "same");

  const testimonial = items.find(({ id }) => id === "testimonial-since-deleted")!;
  assert.equal(itemState(find("testimonials"), testimonial, undefined), "deleted");
  const added = await mockSiteHistory.restore(revision, testimonial, null);
  assert.notEqual(added.id, testimonial.id);
  assert.equal(added.values.customerName, "Imani Clarke");
  assert.notEqual(added.publishStatus, "published");
  await assert.rejects(mockSiteHistory.restore(revision, { collection: "articles", id: "nope" }, null), { code: "not_found" });
});

test("redirects and files are in a version but never offered, since the API refuses them", async () => {
  const [{ revision, itemCount }] = await mockSiteHistory.versions(0, 1);
  const published = await all(revision, itemCount);
  const redirect = published.find(({ collection }) => collection === "redirect-rules")!;
  assert.ok(redirect);
  await assert.rejects(mockSiteHistory.restore(revision, redirect, null), { code: "validation" });
  const collections = await data.listCollections();
  const { items, skipped } = restorableItems([...published, { collection: "custom-gone", id: "x", values: {} }], collections);
  assert.equal(skipped, 1, "only the removed collection's item is reported");
  assert.ok(items.some(({ item }) => item.collection === "articles") && items.some(({ item }) => item.collection === "site-settings"));
  assert.deepEqual(items.filter(({ item }) => ["redirect-rules", "media-library"].includes(item.collection)), []);
  assert.equal(restorableItems([redirect], []).skipped, 0, "nor when the site doesn't list redirects");
});

test("publishing keeps a version, and a staging preview doesn't", async () => {
  await data.publishQueued(undefined, undefined, "staging");
  assert.equal((await mockSiteHistory.versions(0, 25)).length, 2);
  await data.publishQueued();
  assert.equal((await mockSiteHistory.versions(0, 25)).length, 3);
});

test("the API is asked for one version's items and one confirmed restore", async () => {
  const calls: [string, unknown][] = [];
  const history = restSiteHistory((async (path: string, init: RequestInit) => {
    calls.push([path, init.body && JSON.parse(String(init.body))]);
    return { versions: [], records: [] };
  }) as never);
  await history.versions(25, 25);
  await history.items("rev", 0, 100);
  await history.restore("rev", { collection: "articles", id: "a" }, null);
  assert.deepEqual(calls, [
    ["/cms/history?offset=25&limit=25", undefined],
    ["/cms/history?revision=rev&offset=0&limit=100", undefined],
    ["/cms/history", { revision: "rev", collectionId: "articles", recordId: "a", confirm: true, expectedModifiedAt: null }]
  ]);
});

test("a refused restore says what to do next", () => {
  assert.match(restoreFailure({ code: "schema_changed" }).message, /by hand/);
  assert.equal(restoreFailure({ code: "conflict" }).stale, true);
  assert.equal(restoreFailure({ code: "forbidden" }).final, true);
  assert.match(restoreFailure(new Error("x")).message, /try again/);
  assert.equal(notOnThisSite({ code: "feature_disabled" }), true);
  assert.equal(notOnThisSite(new Error("offline")), false);
});

test("an API without these routes hides them, and never reads as lost access or a bad connection", () => {
  const missing = new ApiRequestError("api", "not_found", "Route not found.", 404);
  assert.equal(notOnThisSite(missing), true);
  assert.equal(notOnThisSite(new ApiRequestError("api", "internal", "Oops.", 500)), false);
  for (const failure of [historyFailure(missing, "Not on this website.", "fallback"), contentFailure(missing, "fallback")]) {
    assert.equal(failure.final, true);
    assert.doesNotMatch(failure.message, /access|connection|fallback/i);
  }
  assert.match(historyFailure({ code: "forbidden", status: 403 }, "missing", "fallback").message, /access/);
  assert.deepEqual(historyFailure(new Error("offline"), "missing", "fallback"), { message: "fallback" });
});
