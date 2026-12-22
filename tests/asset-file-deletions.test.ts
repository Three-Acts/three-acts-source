import assert from "node:assert/strict";
import { it } from "node:test";

// The mock adapter models browser latency through window.setTimeout and reads its scenario switches from sessionStorage.
const settings = new Map<string, string>();
Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: { setTimeout: globalThis.setTimeout.bind(globalThis), sessionStorage: { getItem: (key: string) => settings.get(key) ?? null } }
});
const { mockCmsBackend, mockFileDeletions, mockFileStored } = await import("../src/cms/mock-adapter.ts");
const { MOCK_DEPLOY_KEY } = await import("../src/cms/mock-faults.ts");
const { data, publishing, storage } = mockCmsBackend;

async function uploadedAsset(name: string) {
  const { url } = await storage.uploadAsset("media-library", "file", new File([new Uint8Array([1, 2, 3])], name, { type: "image/jpeg" }));
  const asset = await data.createRecord("media-library", { assetName: name, file: url, license: "owned" });
  return { id: asset.id, url };
}

it("keeps a deleted asset's file until the next publish is live, then deletes it, as the API does", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });

  // With a site to rebuild: the file goes once the new deployment is READY.
  const first = await uploadedAsset("first.jpg");
  await data.deleteRecord("media-library", first.id);
  assert.deepEqual(mockFileDeletions(), [first.url]);
  assert.ok(mockFileStored(first.url));

  // A rebuild with no publish since the delete still shows it.
  t.mock.timers.tick(1000);
  const rebuild = await publishing.deploy();
  const rebuilding = await publishing.deployStatus({ after: rebuild.baselineDeploymentId, since: rebuild.triggeredAt });
  t.mock.timers.tick(5000);
  assert.equal((await publishing.deployStatus({ id: rebuilding.id })).state, "READY");
  assert.ok(mockFileStored(first.url), "the live content is the last publish's");

  // Publish, then the rebuild the CMS starts.
  t.mock.timers.tick(1000);
  await data.publishQueued();
  assert.ok(mockFileStored(first.url));
  t.mock.timers.tick(1000);
  const { baselineDeploymentId, triggeredAt } = await publishing.deploy();
  assert.ok(mockFileStored(first.url), "the old build is live until the rebuild is ready");
  // The way the CMS polls (use-site-publishing.tsx): by baseline until it has the id, then by id.
  const building = await publishing.deployStatus({ after: baselineDeploymentId, since: triggeredAt });
  assert.equal(building.state, "QUEUED");
  assert.ok(building.id);
  assert.ok(mockFileStored(first.url));
  t.mock.timers.tick(5000);
  assert.equal((await publishing.deployStatus({ id: building.id })).state, "READY");
  assert.equal(mockFileStored(first.url), false);
  assert.deepEqual(mockFileDeletions(), []);

  // A seeded asset links to an outside CDN: nothing to delete.
  const { records } = await data.listRecords("media-library", {});
  const seeded = records.find(({ values }) => typeof values.file === "string" && values.file.startsWith("https://"))!;
  await data.deleteRecord("media-library", seeded.id);
  assert.deepEqual(mockFileDeletions(), []);

  // Without one, the publish itself is the moment the snapshot goes live.
  settings.set(MOCK_DEPLOY_KEY, "unconfigured");
  const second = await uploadedAsset("second.jpg");
  await data.deleteRecord("media-library", second.id);
  t.mock.timers.tick(10);
  await data.publishQueued();
  assert.equal(mockFileStored(second.url), false);
  assert.deepEqual(mockFileDeletions(), []);
});

it("blocks direct deletion and replacement while allowing metadata edits to an image used by site settings", async () => {
  const { records } = await data.listRecords("media-library", {});
  const asset = records.find(({ values }) => values.assetName === "og-default-template.jpg")!;
  assert.ok(asset);
  await assert.rejects(data.deleteRecord("media-library", asset.id), /still in use/);
  await assert.rejects(data.saveRecord("media-library", {
    ...asset, values: { ...asset.values, file: "https://example.com/new.jpg" }
  }), /still in use/);
  const metadata = await data.saveRecord("media-library", { ...asset, values: { ...asset.values, altText: "A new description" } });
  assert.equal(metadata.values.altText, "A new description");
  assert.equal(metadata.values.file, asset.values.file);
});

it("a staging-only reference prevents deletion until the new snapshot stops using the file", async () => {
  const { captureMockStage } = await import("../src/cms/mock-asset-uses.ts");
  const { assertRestorableMockAssets } = await import("../src/cms/mock-adapter.ts");
  const { url, id } = await uploadedAsset("staging-only.jpg");
  const record = (await data.listRecords("articles", { limit: 1 })).records[0]!;
  const values = { body: JSON.stringify({ href: url + "?v=1" }) };
  captureMockStage({ articles: [{ ...record, values, liveValues: null }] });
  await assert.rejects(data.deleteRecord("media-library", id), /still in use/);
  assert.deepEqual(mockFileDeletions(), []);
  assertRestorableMockAssets(values);
  captureMockStage({});
  await data.deleteRecord("media-library", id);
  assert.ok(mockFileStored(url));
  assert.throws(() => assertRestorableMockAssets(values), /queued for deletion/);
  await assert.rejects(data.saveRecord("articles", {
    ...record, publishStatus: "draft", values: { ...record.values, coverImage: url }
  }), /queued for deletion/);
  await assert.rejects(data.createRecord("media-library", { assetName: "copy.jpg", file: url, license: "owned" }), /queued for deletion/);
  settings.set(MOCK_DEPLOY_KEY, "unconfigured");
  await data.publishQueued();
  assert.throws(() => assertRestorableMockAssets(values), /file used by this version is missing/);
  assert.equal(mockFileStored(url), false);
});

it("a previous draft cannot restore a deleted asset while its file still awaits collection", async () => {
  const { mockVersionHistory } = await import("../src/cms/mock-adapter.ts");
  const { url, id } = await uploadedAsset("history.jpg");
  const draft = await data.createRecord("articles", { title: "History", coverImage: url + "#photo" });
  const current = await data.saveRecord("articles", {
    ...draft, publishStatus: "draft", values: { ...draft.values, coverImage: "" }
  });
  const [version] = (await mockVersionHistory.list("articles", draft.id, 0)).versions;
  await data.deleteRecord("media-library", id);
  assert.ok(mockFileStored(url));
  await assert.rejects(mockVersionHistory.restore("articles", draft.id, version.id, current.modifiedAt), /queued for deletion/);
  assert.equal((await data.getRecord("articles", draft.id)).values.coverImage, "");
});

it("staging keeps a manual redirect target protected after the rule is removed until restaging", async () => {
  const { mockStageUses } = await import("../src/cms/mock-asset-uses.ts");
  const { url, id } = await uploadedAsset("download.jpg");
  const rule = await data.createRecord("redirect-rules", { sourcePath: "download", targetUrl: url, notes: "Internal notes" });
  await data.publishQueued(undefined, undefined, "staging");
  await data.deleteRecord("redirect-rules", rule.id);
  assert.deepEqual(mockStageUses([url]).map(use => [use.collectionId, use.recordTitle, use.fieldPath, use.snapshot]),
    [["redirect-rules", "download", "targetUrl", "staging"]]);
  await assert.rejects(data.deleteRecord("media-library", id), /still in use/);
  await data.publishQueued(undefined, undefined, "staging");
  assert.deepEqual(mockStageUses([url]), []);
  await data.deleteRecord("media-library", id);
});

it("an uploaded replacement keeps the previous file protected by staging until restaged", async () => {
  const { captureMockStage } = await import("../src/cms/mock-asset-uses.ts");
  const original = await uploadedAsset("earlier.jpg");
  const asset = await data.getRecord("media-library", original.id);
  const article = (await data.listRecords("articles", { limit: 1 })).records[0]!;
  captureMockStage({ articles: [{ ...article, values: { coverImage: original.url }, liveValues: null }] });
  const replacement = await storage.uploadAsset("media-library", "file", new File(["second"], "current.jpg", { type: "image/jpeg" }));
  const saved = await data.saveRecord("media-library", {
    ...asset, values: { ...asset.values, assetName: "current.jpg", file: replacement.url }
  }, { expectedModifiedAt: asset.modifiedAt });
  assert.equal(saved.values.file, replacement.url);
  assert.deepEqual(JSON.parse(String(saved.values.previousFiles)), [{ url: original.url, name: "earlier.jpg" }]);
  await assert.rejects(data.deleteRecord("media-library", original.id), /still in use/);
  assert.ok(!mockFileDeletions().includes(original.url));
  captureMockStage({});
  await data.deleteRecord("media-library", original.id);
  for (const url of [original.url, replacement.url]) assert.ok(mockFileDeletions().includes(url));
});
