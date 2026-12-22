import assert from "node:assert/strict";
import { test } from "node:test";
import { createApiClient } from "@three-acts/sdk";
import { seedCollections } from "@three-acts/authoring/cms/seed";
import { mockCmsBackend, mockVersionHistory } from "../src/cms/mock-adapter";
import { collectionRegistry } from "../src/cms/registry";
import { hasVersionHistory, restVersionHistory, versionChanges } from "../src/cms/version-history";
import type { CmsRecord } from "../src/cms/types";

const { data } = mockCmsBackend;
Object.defineProperty(globalThis, "window", {
  value: { setTimeout: (callback: () => void) => queueMicrotask(callback) },
  configurable: true
});

test("history reads and restores use the scoped SDK transport without submitting arbitrary field values", async () => {
  const requests: { url: string; init: RequestInit }[] = [];
  const row = seedCollections.articles[0];
  const { apiFetch } = createApiClient({
    workspace: "client", site: "shop", getAuthToken: () => "editor-token",
    fetch: async (url, init) => {
      requests.push({ url: String(url), init: init! });
      const data = init?.method === "POST" ? { record: row } : { versions: [], hasMore: false };
      return Response.json({ ok: true, data });
    }
  });
  const history = restVersionHistory(apiFetch);
  assert.deepEqual(await history.list("products", "one/two", 20), { versions: [], hasMore: false });
  assert.deepEqual(await history.restore("products", "one/two", "selected", "v2"), row);
  for (const { init } of requests) {
    const headers = new Headers(init.headers);
    assert.equal(headers.get("X-Workspace"), "client");
    assert.equal(headers.get("X-Site"), "shop");
    assert.equal(headers.get("Authorization"), "Bearer editor-token");
  }
  assert.equal(requests[0].url, "/api/cms/collections/products/records/one%2Ftwo/history?offset=20");
  assert.equal(requests[0].init.cache, "no-store");
  assert.equal(requests[1].url, "/api/cms/collections/products/records/one%2Ftwo/history");
  assert.deepEqual(JSON.parse(String(requests[1].init.body)), { versionId: "selected", expectedModifiedAt: "v2" });
});

async function edit(collectionId: string, record: CmsRecord, values: CmsRecord["values"]) {
  return data.saveRecord(collectionId, { ...record, values: { ...record.values, ...values } }, { expectedModifiedAt: record.modifiedAt });
}

test("a restore preserves live values and makes its own version, with stale and wrong-record restores rejected", async () => {
  const [article, other] = seedCollections.articles;
  const first = await edit("articles", article, { title: "First revision" });
  const second = await edit("articles", first, { title: "Second revision" });
  const { versions } = await mockVersionHistory.list("articles", article.id, 0);
  assert.equal(versions.length, 2);
  assert.equal(versions[0].values.title, first.values.title);
  assert.equal(versions[1].createdAt, article.modifiedAt);
  assert.ok(!("readingTime" in versions[0].values));
  await assert.rejects(mockVersionHistory.restore("articles", article.id, versions[0].id, article.modifiedAt), { code: "conflict" });
  await assert.rejects(mockVersionHistory.restore("articles", other.id, versions[0].id, other.modifiedAt), { code: "not_found" });
  const restored = await mockVersionHistory.restore("articles", article.id, versions[0].id, second.modifiedAt);
  assert.equal(restored.publishStatus, "draft");
  assert.equal(restored.values.title, "First revision");
  assert.deepEqual(restored.liveValues, article.liveValues);
  const latest = await mockVersionHistory.list("articles", article.id, 0);
  assert.equal(latest.versions.length, 3);
  assert.equal(latest.versions[0].values.title, "Second revision");
});

test("page imports and site settings retain metadata but never restore page routing", async () => {
  const page = seedCollections["page-settings"][0];
  const { records: [changed] } = await data.importUpdates("page-settings", "pagePath", [
    { pagePath: page.values.pagePath, pageName: "An imported name", ogTitle: "A new title" }
  ]);
  const [version] = (await mockVersionHistory.list("page-settings", page.id, 0)).versions;
  assert.ok(!("pagePath" in version.values));
  const fields = versionChanges(collectionRegistry.find(c => c.id === "page-settings")!, changed.values, version.values);
  assert.deepEqual(fields.map(field => field.key).sort(), ["ogTitle", "pageName"]);
  const restored = await mockVersionHistory.restore("page-settings", page.id, version.id, changed.modifiedAt);
  assert.equal(restored.values.ogTitle, page.values.ogTitle);
  assert.equal(restored.values.pageName, page.values.pageName);
  const site = seedCollections["site-settings"][0];
  await edit("site-settings", site, { siteName: "Changed website" });
  assert.equal((await mockVersionHistory.list("site-settings", site.id, 0)).versions[0].values.siteName, site.values.siteName);
});

test("commerce and redirect restores never rewind usage tallies, stock, routing identities or analytics", async () => {
  for (const [collectionId, field, excluded] of [
    ["products", "title", ["inventory", "availability"]],
    ["discount-codes", "description", ["timesUsed"]],
    ["redirect-rules", "notes", ["hits", "lastHitAt", "ruleId"]]
  ] as const) {
    const original = seedCollections[collectionId][0];
    const updated = await edit(collectionId, original, { [field]: "Changed copy" });
    const { versions } = await mockVersionHistory.list(collectionId, original.id, 0);
    assert.equal(versions.length, 1);
    for (const key of excluded) assert.ok(!(key in versions[0].values), key);
    const restored = await mockVersionHistory.restore(collectionId, original.id, versions[0].id, updated.modifiedAt);
    assert.equal(restored.values[field], original.values[field]);
    for (const key of excluded) assert.equal(restored.values[key], updated.values[key]);
  }
  for (const id of ["orders", "media-library", "form-submissions", "customers"]) {
    assert.equal(hasVersionHistory(collectionRegistry.find(collection => collection.id === id)!), false);
  }
});

test("history ignores identical saves, paginates newest first and rejects a deleted file", async () => {
  let item = seedCollections.faqs[0];
  await edit("faqs", item, {});
  item = await data.getRecord("faqs", item.id);
  for (let index = 0; index < 21; index++) item = await edit("faqs", item, { answer: "Updated " + index });
  const page = await mockVersionHistory.list("faqs", item.id, 0);
  assert.equal(page.versions.length, 20);
  assert.equal(page.hasMore, true);
  assert.equal(page.versions[0].values.answer, "Updated 19");
  const next = await mockVersionHistory.list("faqs", item.id, 20);
  assert.equal(next.hasMore, false);
  assert.equal(next.versions.length, 1);
  const broken = await edit("faqs", item, { answer: "Link to /mock-storage/removed.jpg" });
  const saved = await edit("faqs", broken, { answer: "New copy" });
  const [version] = (await mockVersionHistory.list("faqs", item.id, 0)).versions;
  await assert.rejects(mockVersionHistory.restore("faqs", item.id, version.id, saved.modifiedAt), { code: "validation" });
  assert.equal((await data.getRecord("faqs", item.id)).values.answer, "New copy");
});

test("the server can withhold history for public redirects without disabling dedicated sites", () => {
  const redirects = collectionRegistry.find(collection => collection.id === "redirect-rules")!;
  assert.equal(hasVersionHistory(redirects), true);
  assert.equal(hasVersionHistory({ ...redirects, versionHistory: false }), false);
});
