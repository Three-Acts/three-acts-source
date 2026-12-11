import assert from "node:assert/strict";
import { test } from "node:test";
import type { CmsCollectionSummary, CmsDataAdapter, CmsRecord, CmsStorageAdapter } from "../src/cms/types";
import { createWorkspaceController } from "../src/workspace/controller";

// Final review N5: a save must not hand every field a new (empty) error list,
// or each field slot re-renders on every save.

const tick = async () => {
  for (let index = 0; index < 30; index++) await Promise.resolve();
};

const articles = {
  id: "articles",
  label: "Articles",
  mode: "editorial",
  titleField: "title",
  fields: [{ key: "title", label: "Title", type: "text" }],
  listColumns: [],
  count: 1,
  queuedCount: 0
} as unknown as CmsCollectionSummary;

test("the empty field-error list keeps its identity across saves and discards (N5)", async () => {
  const rows: CmsRecord[] = [{ id: "r1", publishStatus: "draft", createdAt: "c", modifiedAt: "m1", values: { title: "A" }, liveValues: null }];
  let clock = 1;
  const data = {
    listCollections: async () => [articles],
    listRecords: async () => ({ records: structuredClone(rows), total: rows.length }),
    getRecord: async (_c: string, id: string) => structuredClone(rows.find((row) => row.id === id)!),
    saveRecord: async (_c: string, record: CmsRecord) => {
      Object.assign(rows[0], { values: { ...record.values }, modifiedAt: `m${++clock}` });
      return structuredClone(rows[0]);
    }
  } as unknown as CmsDataAdapter;
  const controller = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  const session = controller.actions.session;
  controller.actions.collections.load();
  await tick();
  session.select("r1");
  session.load("articles", "r1");
  await tick();
  const before = controller.views.session(controller.store.get()).fieldErrors;
  assert.equal(before.length, 0);
  session.updateValue("title", "B");
  await session.save();
  assert.equal(rows[0].values.title, "B");
  assert.equal(controller.views.session(controller.store.get()).fieldErrors, before, "a save keeps the same empty list");
  session.updateValue("title", "C");
  session.discard();
  assert.equal(controller.views.session(controller.store.get()).fieldErrors, before, "a discard keeps the same empty list");
});
