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
