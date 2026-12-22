import assert from "node:assert/strict";
import test from "node:test";
import { createApiClient } from "@three-acts/sdk";
import { createMockSlugRedirect, mockCmsBackend, mockVersionHistory } from "../src/cms/mock-adapter";
import { matchingRedirects, requestSlugRedirect, slugPaths } from "../src/cms/slug-redirect";

const input = { collectionId: "articles", recordId: "article-afternoon-launch", liveSlug: "ship-a-client-site-in-an-afternoon", slug: "new-site" };

test("the prompt names local paths and refuses blank, unchanged, ambiguous or unsafe slugs", () => {
  assert.deepEqual(slugPaths("https://custom.example/blog/", input), {
    sourcePath: "blog/" + input.liveSlug, targetUrl: "/blog/new-site", ruleId: "slug:articles:article-afternoon-launch:" + input.liveSlug
  });
  assert.equal(slugPaths("example.test/blog/", { ...input, liveSlug: "release.v1", slug: "release.v2" })?.sourcePath, "blog/release.v1");
  for (const slug of ["", input.liveSlug, "x/y", ".", "..", "../", "invalid#anchor", "x".repeat(256)]) {
    assert.equal(slugPaths("example.test/blog/", { ...input, slug }), null);
  }
});

test("the scoped REST client sends only the slug pair and record identity", async () => {
  const client = createApiClient({
    baseUrl: "https://api.example.test/api",
    fetch: async (url, init) => {
      assert.equal(String(url), "https://api.example.test/api/cms/collections/articles/records/article%2Fone/redirect");
      assert.equal(init?.method, "POST");
      assert.deepEqual(JSON.parse(String(init?.body)), { liveSlug: input.liveSlug, slug: input.slug });
      return Response.json({ ok: true, data: { id: "rule" } });
    }
  });
  const result = await requestSlugRedirect(client.apiFetch, { ...input, recordId: "article/one" });
  assert.equal(result.id, "rule");
});

test("a saved slug change creates one optional mock 301 and later edits require confirming its update", async t => {
  Object.defineProperty(globalThis, "window", { configurable: true, value: { setTimeout } });
  t.after(() => { Reflect.deleteProperty(globalThis, "window"); });
  const { data } = mockCmsBackend;
  const article = await data.getRecord("articles", input.recordId);
  await assert.rejects(createMockSlugRedirect(input), { code: "conflict" });
  const draft = await data.saveRecord("articles", { ...article, values: { ...article.values, slug: input.slug } });
  const source = "blog/" + input.liveSlug;
  const matches = async () => matchingRedirects((await data.listRecords("redirect-rules", { search: source })).records, source);
  assert.equal((await matches()).length, 0);
  const rule = await createMockSlugRedirect(input);
  assert.equal(rule.values.targetUrl, "/blog/new-site");
  assert.equal(rule.values.statusCode, "301");
  assert.equal((await createMockSlugRedirect(input)).id, rule.id);
  assert.equal((await matches()).length, 1);
  for (const patch of [{ sourcePath: "other" }, { targetUrl: "/new" }]) {
    await assert.rejects(data.saveRecord("redirect-rules", { ...rule, values: { ...rule.values, ...patch } }), /manual redirect/);
  }
  await assert.rejects(data.importUpdates("redirect-rules", "sourcePath", [{ sourcePath: source, targetUrl: "/new" }]), /manual redirect/);
  const noted = await data.saveRecord("redirect-rules", { ...rule, values: { ...rule.values, notes: "Updated" } });
  const { versions } = await mockVersionHistory.list("redirect-rules", rule.id, 0);
  assert.equal(versions[0].values.targetUrl, undefined);
  assert.equal(versions[0].values.sourcePath, undefined);
  const next = { ...input, slug: "another-site" };
  await data.saveRecord("articles", { ...draft, values: { ...draft.values, slug: next.slug } });
  await assert.rejects(createMockSlugRedirect(next), { code: "conflict" });
  const updated = await createMockSlugRedirect({ ...next, replaceModifiedAt: noted.modifiedAt });
  assert.equal(updated.id, rule.id);
  assert.equal(updated.values.targetUrl, "/blog/another-site");
  const restored = await mockVersionHistory.restore("redirect-rules", rule.id, versions[0].id, updated.modifiedAt);
  assert.equal(restored.values.notes, "");
  assert.equal(restored.values.targetUrl, updated.values.targetUrl);
  assert.equal((await matches()).length, 1);
});
