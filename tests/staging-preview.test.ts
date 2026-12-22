import assert from "node:assert/strict";
import { test } from "node:test";
import { mockCmsBackend } from "../src/cms/mock-adapter.ts";
import { publishTargets } from "../src/cms/publish-targets.ts";
import { createRestCmsBackend } from "../src/cms/rest-backend.ts";
import { collectionRegistry } from "../src/cms/registry.ts";
import type { CmsBackend, SitePublishing } from "../src/cms/types.ts";
import { lacksRenderer, recordPath } from "../src/components/site/preview-document.ts";
import { publishToast } from "../src/lib/publishing-copy.ts";

Object.assign(globalThis, { window: globalThis });
const { data, publishing } = mockCmsBackend;

test("staging shows the open draft and the queue, and nothing is published", async () => {
  const { records } = await data.listRecords("articles");
  const draft = records.find(({ publishStatus }) => publishStatus === "draft" || publishStatus === "not_published")!;
  const version = (await publishing!.get()).environments!.staging!.version;
  const reviewed = [{ collectionId: "articles", id: draft.id, modifiedAt: draft.modifiedAt }];
  const queued = (await data.listCollections()).reduce((total, { queuedCount }) => total + queuedCount, 0);
  const { published } = await data.publishQueued(undefined, reviewed, "staging", version, "preview");
  assert.equal(published, queued + 1);
  assert.deepEqual(await data.getRecord("articles", draft.id), draft);
  await assert.rejects(data.publishQueued(undefined, [{ ...reviewed[0], modifiedAt: "old" }], "staging", version, "preview"), /changed/);
  await assert.rejects(data.publishQueued(undefined, reviewed, "production", undefined, "preview"), /staging/);
});

test("the API is asked for a preview, not a selected publish", async () => {
  const bodies: unknown[] = [];
  const backend = createRestCmsBackend({ apiFetch: (async (_path: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    return { published: 1, revision: "r", preview: true };
  }) as never });
  await backend.data.publishQueued(undefined, [], "staging", "v1", "preview");
  assert.deepEqual(bodies, [{ reviewed: [], target: "staging", version: "v1", preview: true }]);
});

test("a preview builds staging alone, and never without a known version", async () => {
  const calls: unknown[] = [];
  const setup = { destinations: { staging: "https://s.example", production: null }, environments: { staging: { version: "v1" } } } as unknown as SitePublishing;
  const backend = { data: { publishQueued: async (...args: unknown[]) => { calls.push(args); return { published: 1, revision: "r1" }; } }, publishing: {
    get: async () => setup,
    deploy: async (...args: unknown[]) => { calls.push(args); return { triggered: true, state: "pending", triggeredAt: new Date().toISOString(), deploymentId: "dpl_1" }; },
    deployStatus: async () => ({ state: "READY", id: "dpl_1", revision: "r1" })
  } } as unknown as CmsBackend;
  const run = { backend, targets: ["staging" as const], reviewed: [], scope: "preview" as const, destinations: setup.destinations, onProgress() {}, wait: async () => {} };
  assert.deepEqual(await publishTargets({ ...run, environments: setup.environments }), { ok: true, completed: ["staging"] });
  assert.deepEqual(calls, [[undefined, [], "staging", "v1", "preview"], ["r1", "staging", "v1"]]);
  calls.length = 0;
  setup.environments = {};
  assert.equal((await publishTargets({ ...run, environments: {} })).ok, false);
  assert.deepEqual(calls, []);
});

test("the preview opens the page the item is on", () => {
  const collection = (id: string) => collectionRegistry.find((candidate) => candidate.id === id);
  assert.equal(recordPath(collection("articles"), { slug: "hello" }), "/blog/hello");
  assert.equal(recordPath(collection("page-settings"), { pagePath: "/about" }), "/about");
  assert.equal(recordPath(collection("page-settings"), { pagePath: "//evil.example" }), "/");
  assert.equal(recordPath(collection("articles"), { slug: "" }), "/");
  assert.equal(recordPath(collection("site-settings"), {}), "/");
  assert.equal(recordPath(undefined), "/");
});

test("only a missing renderer moves the preview to staging", () => {
  assert.equal(lacksRenderer({ code: "preview_unconfigured" }), true);
  assert.equal(lacksRenderer({ code: "local_preview_unconfigured" }), true);
  for (const code of ["preview_busy", "timeout", "forbidden", undefined]) assert.equal(lacksRenderer({ code }), false);
  assert.equal(publishToast({ kind: "preview-failed", reason: "Add a title.", unconfirmed: false }).description, "Add a title.");
});
