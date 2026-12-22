import assert from "node:assert/strict";
import { test } from "node:test";
import { createApiClient } from "@three-acts/sdk";
import { previewNavigation } from "../src/components/site/preview-navigation";
import { loadPreview } from "../src/components/site/preview-loader";
import { filterPreviewPages, indexPreviewPages, PAGE_HEADING, PAGE_ROW } from "../src/components/site/preview-page-list";
import { preparePreview, previewItems, previewPolicy, previewProblem, requestPreview } from "../src/components/site/preview-document";

const target = { collectionId: "articles", recordId: "saved-row" };
const saved = {
  selectedId: target.recordId, collection: { id: target.collectionId }, record: { id: target.recordId },
  isDirty: false, isSaving: false, hasConflict: false, uploadingField: null
};
const page = {
  path: "/blog", paths: ["/", "/blog"], html: "<h1>Saved content</h1>",
  assetOrigin: "https://preview.example.test", mediaOrigin: "https://media.example.test"
};

test("preview waits for pending edits and reads the saved ID after the flush", async () => {
  const order: string[] = [];
  const result = await preparePreview(async () => {
    order.push("save");
    await Promise.resolve();
    order.push("saved");
    return true;
  }, () => { order.push("read"); return saved; }, true);
  assert.deepEqual(result, target);
  assert.deepEqual(order, ["save", "saved", "read"]);
  assert.equal(await preparePreview(async () => true, () => saved, false), undefined);
  assert.equal(await preparePreview(async () => true, () => ({ ...saved, selectedId: null, record: null }), true), undefined);
});

test("a failed, paused, stale or still-busy editor cannot open a preview", async () => {
  await assert.rejects(preparePreview(async () => false, () => saved, true));
  await assert.rejects(preparePreview(async () => { throw new Error("offline"); }, () => saved, true));
  for (const state of [{ hasConflict: true }, { isDirty: true }, { isSaving: true }, { uploadingField: "image" }, { selectedId: "new" }]) {
    await assert.rejects(preparePreview(async () => true, () => ({ ...saved, ...state }), true));
  }
});

test("preview uses the site's authenticated SDK client with only record identity and the requested path", async () => {
  const requests: RequestInit[] = [];
  const { apiFetch } = createApiClient({
    workspace: "client", site: "campaign", getAuthToken: () => "editor-token",
    fetch: async (url, init) => {
      assert.equal(url, "/api/cms/preview");
      requests.push(init!);
      return Response.json({ ok: true, data: page });
    }
  });
  const signal = new AbortController().signal;
  for (const request of [
    { target }, { target, path: "/blog" },
    { target: { collectionId: "site-settings", recordId: "new-singleton" } },
    { target: { collectionId: "page-settings", recordId: "page" } }
  ]) {
    assert.deepEqual(await requestPreview(apiFetch, request, signal), page);
    const init = requests.at(-1)!;
    const headers = new Headers(init.headers);
    assert.equal(init.method, "POST");
    assert.equal(init.cache, "no-store");
    assert.equal(headers.get("X-Workspace"), "client");
    assert.equal(headers.get("X-Site"), "campaign");
    assert.equal(headers.get("Authorization"), "Bearer editor-token");
    assert.equal(headers.get("Content-Type"), "application/json");
    assert.deepEqual(JSON.parse(String(init.body)), request);
  }
});

test("draft preview accepts only configured origins for assets and keeps active content disabled", () => {
  const policy = previewPolicy(page);
  assert.match(policy, /default-src 'none'/);
  for (const directive of ["script-src", "frame-src", "object-src", "connect-src", "form-action"]) {
    assert.ok(policy.includes(directive + " 'none'"));
  }
  assert.ok(policy.includes("img-src data: https://preview.example.test https://media.example.test"));
  assert.ok(previewPolicy({ assetOrigin: "http://127.0.0.1:4111" }).includes("base-uri http://127.0.0.1:4111"));
  for (const origin of ["http://preview.example.test", "https://u@preview.example.test", "https://preview.example.test/foo", "https://preview.example.test;"]) {
    assert.throws(() => previewPolicy({ assetOrigin: origin }));
  }
  assert.throws(() => previewPolicy({ ...page, mediaOrigin: "http://localhost:3000" }));
});

test("the preview selector uses Source titles, keeps duplicate titles addressable and has readable system page fallbacks", () => {
  const items = previewItems({
    paths: ["/blog/story", "/sign-in", "/blog", "/", "/blog/another-story", "/checkout/complete"],
    pages: [
      { path: "/", label: "Welcome", kind: "page", publishStatus: "published" },
      { path: "/blog/story", label: "From the coast", kind: "cms", publishStatus: "draft" },
      { path: "/blog", label: "Features", kind: "page", publishStatus: "queued_to_publish" },
      { path: "/blog/another-story", label: "From the coast", kind: "cms", publishStatus: "not_published" }
    ]
  });
  assert.deepEqual(items.map(item => item.label), ["Welcome", "Features", "Order confirmation", "Sign in", "From the coast", "From the coast"]);
  assert.deepEqual(items.slice(-2).map(item => item.path), ["/blog/story", "/blog/another-story"]);
  assert.deepEqual(items.slice(-2).map(item => item.publishStatus), ["draft", "not_published"]);
  assert.deepEqual(items.slice(-2).map(item => item.position), ["1 of 2", "2 of 2"]);
  assert.deepEqual(items.slice(-2).map(item => item.group), ["CMS items", "CMS items"]);
  assert.deepEqual(previewItems(page).map(item => item.label), ["Home", "Journal"]);
});

test("FAQ editions use native language names alongside the Source page, independent of SEO or unrelated slugs", () => {
  const items = previewItems({ paths: ["/faq/fr", "/faq/de", "/faq", "/news/fr", "/faq/fr-CA-u-ca-gregory"] });
  assert.deepEqual(items.map(item => item.label), ["FAQ", "FAQ · Deutsch", "FAQ · français", "FAQ · français canadien", "Fr"]);
  assert.ok(items.every(item => item.group === "Static pages"));
  assert.ok(items.every(item => item.publishStatus === undefined));
  const renamed = previewItems({
    paths: ["/faq", "/faq/fr", "/faq/de"],
    pages: [
      { path: "/faq", kind: "page", label: "Help centre", publishStatus: "published" },
      { path: "/faq/de", kind: "page", label: "Hilfe", publishStatus: "draft" }
    ]
  });
  assert.deepEqual(renamed.map(item => item.label), ["Help centre", "Help centre · français", "Hilfe"]);
});

test("preview groups by the actual collection identity, with readable labels and no URL text", () => {
  const paths = ["/post", "/p", "/services", "/", "/category", "/another", "/system"];
  const record = { kind: "cms" as const, publishStatus: "published" as const };
  const items = previewItems({ paths, pages: [
    { ...record, path: "/post", collectionId: "articles", collectionLabel: "Journal", label: "A trip" },
    { ...record, path: "/p", collectionId: "shop", collectionLabel: "Catalogue", label: "Main" },
    { path: "/services", label: "What we do", kind: "page", publishStatus: "draft" },
    { ...record, path: "/category", collectionId: "sections", collectionLabel: "Journal", label: "A trip" },
    { ...record, path: "/another", collectionId: "articles", collectionLabel: "Journal", label: "A trip" },
    { path: "/system", label: "https://example.test/client", kind: "page", publishStatus: "published" }
  ] });
  assert.deepEqual(items.map(item => item.group), [
    "Static pages", "Static pages", "Static pages", "Catalogue", "Journal · 1 of 2", "Journal · 1 of 2", "Journal · 2 of 2"
  ]);
  assert.equal(items.find(item => item.path === "/services")?.label, "What we do");
  assert.equal(items.find(item => item.path === "/system")?.label, "Untitled");
  assert.deepEqual(items.slice(-3).map(item => item.position), ["1 of 2", "2 of 2", undefined]);
});

const settle = () => new Promise<void>(resolve => setImmediate(resolve));

test("page changes coalesce behind an active render, discard stale failures and preserve the most recent anchor", () => {
  const request = { path: "/first" };
  const latest = { path: "/blog", anchor: "#details", navigation: true };
  const first = previewNavigation({}, { type: "open", request });
  const second = previewNavigation(first, { type: "open", request: { path: "/skipped" } });
  const third = previewNavigation(second, { type: "open", request: latest });
  assert.equal(third.request, request);
  assert.equal(third.queued, latest);
  const next = previewNavigation(third, { type: "failed", request, error: { status: 404, code: "preview_page_missing" } });
  assert.equal(next.request, latest);
  assert.equal(next.failure, undefined);
  assert.equal(next.queued, undefined);
});

test("losing access clears visible drafts and queued choices even when a new page was selected", () => {
  const request = { path: "/first" };
  const current = { selection: { path: "/" }, channel: "old", document: "Private", path: "/", items: previewItems(page) };
  const queued = { path: "/next" };
  for (const error of [{ status: 401 }, { status: 403 }, { code: "forbidden" }, { code: "unauthorized" }]) {
    const next = previewNavigation({ current, request, queued }, { type: "failed", request, error });
    assert.deepEqual(next, { failure: { request, problem: previewProblem({ code: "forbidden" }) } });
  }
});

test("only explicit renderer contention gets a bounded retry. Aborting stops pending builds", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  const controller = new AbortController();
  const failure = { status: 429, code: "preview_busy" };
  const render = async () => { calls++; throw failure; };
  const exhausted = assert.rejects(loadPreview(render, controller.signal), failure);
  await settle();
  for (let i = 0; i < 4; i++) {
    assert.equal(calls, i + 1);
    t.mock.timers.tick(5000);
    await settle();
  }
  await exhausted;
  assert.equal(calls, 5);
  const wrongStatus = { ...failure, status: 500 };
  await assert.rejects(loadPreview(async () => { calls++; throw wrongStatus; }, controller.signal), wrongStatus);
  assert.equal(calls, 6);
  const aborted = assert.rejects(loadPreview(render, controller.signal), { name: "AbortError" });
  await settle();
  controller.abort();
  await aborted;
  t.mock.timers.tick(5000);
  assert.equal(calls, 7);
  await assert.rejects(loadPreview(render, controller.signal), { name: "AbortError" });
  assert.equal(calls, 7);
});

test("the preview picker groups by collection identity and searches names, collections and routes", () => {
  const items = previewItems({
    paths: ["/story", "/coast", "/people", "/help", "/", "/legacy", "/another"],
    pages: [
      { kind: "cms", path: "/story", label: "Café", collectionId: "stories", collectionLabel: "Articles" },
      { kind: "cms", path: "/coast", label: "From the coast", collectionId: "stories", collectionLabel: "Articles" },
      { kind: "cms", path: "/people", label: "Café", collectionId: "people", collectionLabel: "Writers" },
      { kind: "cms", path: "/another", label: "Another", collectionId: "other", collectionLabel: "Writers" },
      { kind: "cms", path: "/legacy", label: "Older page" }
    ]
  });
  const index = indexPreviewPages(items);
  const all = filterPreviewPages(index, "");
  assert.deepEqual(all.groups.map(group => group.label), ["Static pages", "Articles", "CMS items", "Writers · 1 of 2", "Writers · 2 of 2"]);
  assert.deepEqual(all.paths.slice(0, 4), ["/", "/help", "/story", "/coast"]);
  assert.deepEqual(filterPreviewPages(index, "  cafe ARTICLES  ").paths, ["/story"]);
  assert.deepEqual(filterPreviewPages(index, "/people").paths, ["/people"]);
  assert.deepEqual(filterPreviewPages(index, "cafe").paths, ["/story", "/people"]);
  assert.deepEqual(filterPreviewPages(index, "coast").groups.map(group => group.label), ["Articles"]);
  assert.deepEqual(filterPreviewPages(index, "missing").groups, []);
  assert.deepEqual(all.offsets.slice(0, 3), [PAGE_HEADING, PAGE_HEADING + PAGE_ROW, 2 * (PAGE_HEADING + PAGE_ROW)]);
});

test("preview rejects conflicting, unlisted or malformed page metadata", async () => {
  const item = { path: "/", label: "Home", kind: "page", publishStatus: "published" };
  for (const pages of [
    [item, item], [{ ...item, path: "/unknown" }], [{ ...item, publishStatus: "unknown" }], [{ ...item, label: " " }],
    [{ ...item, kind: "cms", collectionId: "a" }], [{ ...item, kind: "cms", collectionId: "x", collectionLabel: 5 }],
    [{ ...item, kind: "cms", collectionId: "  ", collectionLabel: "Wrong" }],
    [{ ...item, collectionId: "not-a-page", collectionLabel: "Wrong" }]
  ]) {
    const { apiFetch } = createApiClient({ fetch: async () => Response.json({ ok: true, data: { ...page, pages } }) });
    await assert.rejects(requestPreview(apiFetch, {}, new AbortController().signal), /Invalid preview pages/);
  }
});

test("preview errors are actionable and never display raw renderer diagnostics", () => {
  for (const code of ["preview_failed", "preview_unconfigured", "preview_busy", "preview_page_missing", "timeout"]) {
    const problem = previewProblem({ code, message: "Private renderer details" });
    assert.ok(problem.title && problem.detail);
    assert.doesNotMatch(JSON.stringify(problem), /Private renderer details/);
    assert.equal(Boolean(problem.home), code === "preview_page_missing");
  }
});

test("interactive preview permits only nonce-authorized scripts and local bundle URLs while keeping network writes disabled", () => {
  const nonce = "0123456789abcdef0123456789abcdef";
  const policy = previewPolicy(page, nonce);
  assert.ok(policy.includes("script-src 'nonce-" + nonce + "' blob:;"));
  for (const directive of ["frame-src", "object-src", "connect-src", "form-action"]) {
    assert.ok(policy.includes(directive + " 'none'"));
  }
  assert.throws(() => previewPolicy(page, nonce + "' https:"));
});

test("preview accepts private compiled modules but rejects malformed runtime descriptors", async () => {
  const source = Buffer.from("export const name = 'Shop'").toString("base64");
  const modules = { "/_astro/site.ABC.js": source };
  const runtime = { modules, scripts: [] };
  async function request(value: unknown) {
    const { apiFetch } = createApiClient({ fetch: async () => Response.json({ ok: true, data: { ...page, runtime: value } }) });
    return requestPreview(apiFetch, {}, new AbortController().signal);
  }
  assert.deepEqual((await request(runtime)).runtime, runtime);
  for (const value of [
    null, {}, { modules: [], scripts: [] }, { modules, scripts: [null] },
    { modules, scripts: ["</script>"] }, { modules: { "/_astro/app.js": "not base64" }, scripts: [] },
    { modules: { "https://other.example.test/public.js": source }, scripts: [] },
    { modules: { "/_astro/../private.js": source }, scripts: [] }
  ]) await assert.rejects(request(value), /Invalid preview runtime/);
});

test("the local renderer sees saved working values, excluding private collections and publication metadata", async (t) => {
  Object.defineProperty(globalThis, "window", { configurable: true, value: { setTimeout } });
  t.after(() => { Reflect.deleteProperty(globalThis, "window"); });
  const { mockCmsBackend, mockPreviewSnapshot } = await import("../src/cms/mock-adapter");
  const source = await mockCmsBackend.data.getRecord("articles", "article-afternoon-launch");
  const freshTitle = "A new unpublished title";
  await mockCmsBackend.data.saveRecord("articles", {
    ...source, publishStatus: "draft", values: { ...source.values, title: freshTitle }
  });
  const snapshot = mockPreviewSnapshot();
  assert.ok(!("products" in mockPreviewSnapshot(undefined, [])));
  assert.equal(snapshot.articles.find(row => row.id === source.id)?.values.title, freshTitle);
  assert.equal(snapshot.articles.some(row => "liveValues" in row), false);
  assert.equal(snapshot.articles.some(row => row.publishStatus === "not_published"), false);
  for (const key of ["orders", "redirect-rules", "discounts", "form-submissions"]) assert.ok(!(key in snapshot));
  assert.equal(Object.keys(snapshot["site-settings"][0].values).some(key => key.startsWith("analytics")), false);
  const created = await mockCmsBackend.data.createRecord("articles", { title: "Selected only", slug: "selected-only" });
  assert.equal(created.publishStatus, "not_published");
  assert.equal(mockPreviewSnapshot().articles.some(row => row.id === created.id), false);
  assert.equal(mockPreviewSnapshot({ collectionId: "articles", recordId: created.id }).articles.some(row => row.id === created.id), true);
});
