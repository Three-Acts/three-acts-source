import assert from "node:assert/strict";
import { test } from "node:test";
import type { CmsCollectionSummary, CmsDataAdapter, CmsRecord, CmsStorageAdapter } from "../src/cms/types";
import { describeDeleteImpact, describeReferenceCount, loadReferenceUses, recordReferenceUses } from "../src/lib/reference-uses";
import { createWorkspaceController } from "../src/workspace/controller";
import { selectDraftRecord } from "../src/workspace/state";

// Final functional review N2 (client): references are stored by slug, so a
// referenced record's slug never follows its title, the editor says who uses
// it, and the API's refusal names them.

const tick = async () => {
  for (let index = 0; index < 40; index++) await Promise.resolve();
};

const authors = {
  id: "authors",
  label: "Authors",
  mode: "editorial",
  titleField: "name",
  fields: [
    { key: "name", label: "Name", type: "text" },
    { key: "slug", label: "Slug", type: "slug" }
  ],
  listColumns: [],
  count: 2,
  queuedCount: 0
} as unknown as CmsCollectionSummary;

function backend() {
  const authorRows: CmsRecord[] = [
    { id: "a1", publishStatus: "draft", createdAt: "c", modifiedAt: "m1", values: { name: "Maya Rosenbrg", slug: "maya-rosenbrg" }, liveValues: null },
    { id: "a2", publishStatus: "draft", createdAt: "c", modifiedAt: "m1", values: { name: "Nobody Yet", slug: "nobody-yet" }, liveValues: null }
  ];
  const articleRows: CmsRecord[] = [
    { id: "p1", publishStatus: "draft", createdAt: "c", modifiedAt: "m1", values: { title: "First", author: "maya-rosenbrg" }, liveValues: null },
    { id: "p2", publishStatus: "published", createdAt: "c", modifiedAt: "m1", values: { title: "Second", author: "someone-else" }, liveValues: { title: "Second", author: "maya-rosenbrg" } }
  ];
  const data = {
    listCollections: async () => [authors],
    listRecords: async (collectionId: string) => {
      const rows = collectionId === "articles" ? articleRows : collectionId === "authors" ? authorRows : [];
      return { records: structuredClone(rows), total: rows.length };
    },
    getRecord: async (_c: string, id: string) => structuredClone(authorRows.find((row) => row.id === id)!),
    saveRecord: async (_c: string, record: CmsRecord) => {
      const row = authorRows.find((item) => item.id === record.id)!;
      if (record.values.slug !== row.values.slug && row.id === "a1") {
        throw Object.assign(new Error("Slug “maya-rosenbrg” is used by 2 articles."), {
          name: "CmsError",
          code: "validation",
          details: { field: "slug", references: [{ collectionId: "articles", collectionLabel: "Articles", id: "p1", title: "First" }, { collectionId: "articles", collectionLabel: "Articles", id: "p2", title: "Second" }] }
        });
      }
      Object.assign(row, { values: { ...record.values }, modifiedAt: "m2" });
      return structuredClone(row);
    }
  } as unknown as CmsDataAdapter;
  return { data, authorRows };
}

test("uses include working values and live snapshots, counted in the collection's words (N2)", async () => {
  const { data } = backend();
  await loadReferenceUses(data, "authors");
  const uses = recordReferenceUses(data, "authors", { values: { slug: "maya-rosenbrg" } });
  assert.deepEqual(uses?.map((use) => use.title).sort(), ["First", "Second"]);
  assert.equal(describeReferenceCount(uses!), "2 articles");
  assert.equal(describeReferenceCount(uses!.slice(0, 1)), "1 article");
  assert.deepEqual(recordReferenceUses(data, "authors", { values: { slug: "nobody-yet" } }), []);
});

async function openAuthor(id: string) {
  const { data, authorRows } = backend();
  const controller = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  const stop = controller.connect();
  const session = controller.actions.session;
  controller.actions.collections.load();
  await tick();
  controller.actions.collections.select("authors");
  session.select(id);
  session.load("authors", id);
  await tick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await tick();
  return { controller, session, authorRows, stop };
}

test("a referenced record's slug never follows its title; the editor lists who uses it (N2)", async () => {
  const { controller, session, stop } = await openAuthor("a1");
  try {
    const view = controller.views.session(controller.store.get());
    assert.deepEqual(view.referenceUses?.map((use) => use.id).sort(), ["p1", "p2"], "the uses are known");
    session.updateValue("name", "Maya Rosenberg"); // fixing a typo in the name
    assert.equal(selectDraftRecord(controller.store.get())?.values.slug, "maya-rosenbrg", "the slug stays put");
    session.discard();
  } finally {
    stop();
  }
});

test("an unreferenced record's slug still follows its title (N2)", async () => {
  const { controller, session, stop } = await openAuthor("a2");
  try {
    assert.deepEqual(controller.views.session(controller.store.get()).referenceUses, []);
    session.updateValue("name", "Nobody Now");
    assert.equal(selectDraftRecord(controller.store.get())?.values.slug, "nobody-now");
    session.discard();
  } finally {
    stop();
  }
});

test("a refused slug change shows inline on the slug field and names the records (N2)", async () => {
  const { controller, session, stop } = await openAuthor("a1");
  try {
    session.updateValue("slug", "maya-r");
    await session.save();
    const view = controller.views.session(controller.store.get());
    assert.equal(view.fieldErrors[0]?.field, "slug");
    assert.match(view.fieldErrors[0]?.message ?? "", /used by 2 articles/);
    assert.deepEqual(view.referenceUses?.map((use) => use.title), ["First", "Second"]);
    session.discard();
  } finally {
    stop();
  }
});

test("deleting a referenced record says who loses the reference (N3)", async () => {
  const { data } = backend();
  await loadReferenceUses(data, "authors");
  const uses = recordReferenceUses(data, "authors", { values: { slug: "maya-rosenbrg" } })!;
  assert.equal(describeDeleteImpact("authors", uses), "Used by 2 articles — their author will show as unavailable.");
  assert.equal(describeDeleteImpact("authors", []), null);
});
