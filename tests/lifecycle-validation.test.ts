import assert from "node:assert/strict";
import test from "node:test";
import { CmsError, type CmsCollection } from "@three-acts/authoring/cms";
import { collectionRegistry } from "../src/cms/registry";
import { mockCmsBackend } from "../src/cms/mock-adapter";

Object.defineProperty(globalThis, "window", { configurable: true, value: { setTimeout: globalThis.setTimeout.bind(globalThis) } });
const { data } = mockCmsBackend;

test("mock uses the same required, typed, unique and draft publication rules as the API", async (t) => {
  const fixture: CmsCollection = {
    id: "mock-lifecycle-validation", label: "Mock lifecycle validation", tableName: "mock_lifecycle_validation",
    fields: [
      { key: "title", label: "Title", type: "text", required: true },
      { key: "slug", label: "Slug", type: "slug" },
      { key: "count", label: "Count", type: "number" },
      { key: "kind", label: "Kind", type: "select", options: [{ label: "Article", value: "article" }] }
    ], listColumns: [{ key: "title", label: "Title" }]
  };
  const other: CmsCollection = { ...fixture, id: "mock-lifecycle-validation-other", fields: [...fixture.fields] };
  collectionRegistry.push(fixture, other);
  t.after(() => {
    collectionRegistry.splice(collectionRegistry.indexOf(fixture), 1);
    collectionRegistry.splice(collectionRegistry.indexOf(other), 1);
  });
  const valid = await data.createRecord(fixture.id, { title: "Live title", slug: "one", kind: "article" });
  const blank = await data.createRecord(fixture.id);
  const dataModeFixture = { ...fixture, id: "mock-lifecycle-data-required", mode: "data" as const };
  collectionRegistry.push(dataModeFixture);
  t.after(() => collectionRegistry.splice(collectionRegistry.indexOf(dataModeFixture), 1));
  const blankDataRecord = await data.createRecord(dataModeFixture.id);
  await assert.rejects(data.saveRecord(dataModeFixture.id, blankDataRecord), /Title is required/);
  assert.equal((await data.getRecord(dataModeFixture.id, blankDataRecord.id)).values.title, "");
  await assert.rejects(data.importRecords(dataModeFixture.id, [{ title: "Complete", cover: "/cover.jpg" }, { title: "" }]), /Title is required/);
  assert.equal((await data.listRecords(dataModeFixture.id)).total, 1, "data import validation is all-or-nothing");
  await assert.rejects(data.setPublishStatus(fixture.id, [valid.id, blank.id], "queued_to_publish"), /Title is required/);
  assert.equal((await data.getRecord(fixture.id, valid.id)).publishStatus, "not_published");
  await assert.rejects(data.setPublishStatus(fixture.id, [valid.id, "missing"], "draft"), (error: unknown) => error instanceof CmsError && error.code === "not_found");
  assert.equal((await data.getRecord(fixture.id, valid.id)).publishStatus, "not_published");
  await assert.rejects(data.saveRecord(fixture.id, { ...valid, values: { ...valid.values, count: Infinity } }), /Count must be a number/);
  await assert.rejects(data.saveRecord(fixture.id, { ...valid, values: { ...valid.values, kind: "unknown" } }), /configured options/);
  await assert.rejects(data.importRecords(fixture.id, [{ slug: "two" }, { slug: "two" }]), /Slug must be unique/);
  assert.equal((await data.listRecords(fixture.id)).total, 2);
  await assert.rejects(data.createRecord(fixture.id, { slug: "one" }), /Slug must be unique/);

  await data.setPublishStatus(fixture.id, [valid.id], "queued_to_publish");
  await data.publishQueued(fixture.id);
  const live = await data.getRecord(fixture.id, valid.id);
  const draft = await data.saveRecord(fixture.id, { ...live, publishStatus: "draft", values: { ...live.values, title: "" } });
  assert.equal(draft.publishStatus, "draft");
  assert.equal(draft.liveValues?.title, "Live title");
  const queued = await data.saveRecord(fixture.id, { ...draft, publishStatus: "queued_to_publish", values: { ...draft.values, title: "Working title" } });
  const [dequeued] = await data.setPublishStatus(fixture.id, [queued.id], "draft");
  assert.equal(dequeued.publishStatus, "draft");
  assert.equal(dequeued.liveValues?.title, "Live title");
  assert.equal((await data.publishQueued(fixture.id)).published, 0);

  // A schema change can make a previously valid queue incomplete; preflight still protects every collection.
  const waiting = await data.createRecord(fixture.id, { title: "Do not promote", slug: "waiting" });
  const nowInvalid = await data.createRecord(other.id, { title: "Needs new field" });
  await data.setPublishStatus(fixture.id, [waiting.id], "queued_to_publish");
  await data.setPublishStatus(other.id, [nowInvalid.id], "queued_to_publish");
  other.fields.push({ key: "newRequired", label: "New required field", type: "text", required: true });
  await assert.rejects(data.publishQueued(), /New required field is required/);
  const unchanged = await data.getRecord(fixture.id, waiting.id);
  assert.equal(unchanged.publishStatus, "queued_to_publish");
  assert.equal(unchanged.liveValues, null);
});


test("mock redirect defaults and required status code match REST saves and imports", async (t) => {
  const redirect = await data.createRecord("redirect-rules", { sourcePath: "mock-redirect-code-proof", targetUrl: "/about" });
  t.after(() => data.deleteRecord("redirect-rules", redirect.id));
  assert.equal(redirect.values.statusCode, "301");
  assert.equal(redirect.values.permanent, true);
  await assert.rejects(data.saveRecord("redirect-rules", { ...redirect, values: { ...redirect.values, statusCode: "" } }), /Status code is required/);
  const [imported] = await data.importRecords("redirect-rules", [{ sourcePath: "mock-redirect-default-import", targetUrl: "/about" }]);
  t.after(() => data.deleteRecord("redirect-rules", imported.id));
  assert.equal(imported.values.statusCode, "301");
  assert.equal(imported.values.permanent, true);
  await assert.rejects(data.importRecords("redirect-rules", [{ sourcePath: "mock-redirect-blank-code", targetUrl: "/about", statusCode: "" }]), /Status code is required/);
});
