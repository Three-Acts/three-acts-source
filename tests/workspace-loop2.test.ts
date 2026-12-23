import assert from "node:assert/strict";
import { test } from "node:test";
import { CmsError } from "@three-acts/authoring/cms";
import type { CmsCollectionSummary, CmsDataAdapter, CmsRecord, CmsStorageAdapter } from "../src/cms/types";
import { describeSaveIssue, describeStatusIssue, saveStateOf } from "../src/components/editor/save-state";
import { createWorkspaceController } from "../src/workspace/controller";
import { fieldsOfError } from "../src/workspace/record-session";
import { isSlugLinked, linkedSlugUpdate, slugify } from "../src/workspace/slug";

// Interface review UX-03/04/11/21/26 and functional review F3/F5 (client side).

const tick = async () => {
  for (let index = 0; index < 30; index++) await Promise.resolve();
};

const articles = {
  id: "articles",
  label: "Articles",
  mode: "editorial",
  titleField: "title",
  fields: [
    { key: "title", label: "Title", type: "text" },
    { key: "slug", label: "Slug", type: "slug" },
    { key: "coverImage", label: "Cover image", type: "image" },
    { key: "publishedAt", label: "Published at", type: "datetime" }
  ],
  listColumns: [],
  count: 2,
  queuedCount: 0
} as unknown as CmsCollectionSummary;

const record = (values: CmsRecord["values"], liveValues: CmsRecord["liveValues"] = null, id = "r1"): CmsRecord => ({ id, publishStatus: "not_published", createdAt: "c", modifiedAt: "v1", values, liveValues });

type Backend = {
  rows: CmsRecord[];
  deleted: string[];
  saveError?: (record: CmsRecord) => Error | null;
  statusError?: (ids: string[]) => Error | null;
};

function workspace(backend: Backend) {
  let version = 1;
  let created = 0;
  const data = {
    listCollections: async () => [articles],
    listRecords: async () => ({ records: structuredClone(backend.rows), total: backend.rows.length }),
    getRecord: async (_c: string, id: string) => structuredClone(backend.rows.find((row) => row.id === id)!),
    createRecord: async () => {
      created += 1;
      const fresh = record({ title: "", slug: "" }, null, `new${created}`);
      backend.rows.push(structuredClone(fresh));
      return fresh;
    },
    deleteRecord: async (_c: string, id: string) => {
      backend.deleted.push(id);
      backend.rows = backend.rows.filter((row) => row.id !== id);
    },
    saveRecord: async (_c: string, next: CmsRecord) => {
      const error = backend.saveError?.(next);
      if (error) throw error;
      const row = backend.rows.find((item) => item.id === next.id)!;
      version += 1;
      Object.assign(row, { values: { ...next.values }, publishStatus: next.publishStatus, modifiedAt: `v${version}` });
      return structuredClone(row);
    },
    setPublishStatus: async (_c: string, ids: string[], status: CmsRecord["publishStatus"]) => {
      const error = backend.statusError?.(ids);
      if (error) throw error;
      return backend.rows.filter((row) => ids.includes(row.id)).map((row) => Object.assign(row, { publishStatus: status }));
    }
  } as unknown as CmsDataAdapter;
  const controller = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  return { controller, session: controller.actions.session, list: controller.actions.list };
}

async function open(backend: Backend, id = "r1") {
  const ws = workspace(backend);
  ws.controller.actions.collections.load();
  await tick();
  ws.controller.actions.list.load("articles");
  await tick();
  ws.session.select(id);
  ws.session.load("articles", id);
  await tick();
  return ws;
}

test("slugify folds case, accents and punctuation", () => {
  assert.equal(slugify("Getting the most out of Field!"), "getting-the-most-out-of-field");
  assert.equal(slugify("  Crème brûlée & coffee  "), "creme-brulee-and-coffee");
  assert.equal(slugify("---"), "");
});

test("the slug follows the title only while the record has never been live and the slug is untouched (UX-04)", () => {
  const fresh = record({ title: "Hello", slug: "" });
  assert.deepEqual(linkedSlugUpdate(articles, fresh, "title", "Hello world"), { key: "slug", value: "hello-world" });
  const following = record({ title: "Hello", slug: "hello" });
  assert.deepEqual(linkedSlugUpdate(articles, following, "title", "Hello again"), { key: "slug", value: "hello-again" });
  const handEdited = record({ title: "Hello", slug: "my-own-slug" });
  assert.equal(linkedSlugUpdate(articles, handEdited, "title", "Hello again"), null, "a hand-edited slug is never overwritten");
  assert.equal(isSlugLinked(articles, handEdited), false);
  const live = record({ title: "Hello", slug: "hello" }, { title: "Hello", slug: "hello" });
  assert.equal(linkedSlugUpdate(articles, live, "title", "Renamed"), null, "a live URL never moves on its own");
  assert.equal(linkedSlugUpdate(articles, fresh, "slug", "x"), null, "only the title drives it");
});

test("typing a title fills the slug of a new record; editing the slug by hand stops it (UX-04)", async () => {
  const backend: Backend = { rows: [record({ title: "", slug: "" })], deleted: [] };
  const { controller, session } = await open(backend);
  session.updateValue("title", "First draft");
  assert.equal(controller.store.get().session.draft?.values.slug, "first-draft");
  session.updateValue("slug", "custom");
  session.updateValue("title", "Second title");
  assert.equal(controller.store.get().session.draft?.values.slug, "custom");
  await session.shutdown();
});

test("a refused queue names every field; each drops out as it is edited, then the issue clears (UX-03, UX-11)", async () => {
  const backend: Backend = {
    rows: [record({ title: "T", slug: "t", coverImage: "", publishedAt: "" })],
    deleted: [],
    saveError: (next) =>
      next.publishStatus === "queued_to_publish"
        ? new CmsError("validation", "2 fields need attention: Cover image is required; Published at is required.", {
            details: { field: "coverImage", fields: [{ field: "coverImage", message: "Cover image is required." }, { field: "publishedAt", message: "Published at is required." }] }
          })
        : null
  };
  const { controller, session } = await open(backend);
  assert.equal(await session.changeStatus("queued_to_publish"), false);
  let issue = controller.views.session(controller.store.get()).statusIssue!;
  assert.deepEqual(issue.fields.map((item) => item.field), ["coverImage", "publishedAt"]);
  const labelOf = (key: string) => articles.fields.find((field) => field.key === key)!.label;
  assert.equal(describeStatusIssue(issue, labelOf), "Can't queue to publish yet — 2 fields need attention: Cover image, Published at");
  session.updateValue("coverImage", "{\"src\":\"/a.jpg\"}");
  issue = controller.views.session(controller.store.get()).statusIssue!;
  assert.deepEqual(issue.fields.map((item) => item.field), ["publishedAt"]);
  assert.equal(describeStatusIssue(issue, labelOf), "Can't queue to publish yet — Published at is required.");
  session.updateValue("publishedAt", "2026-11-07T10:00:00.000Z");
  assert.equal(controller.views.session(controller.store.get()).statusIssue, null, "no stale banner once every named field changed");
  await session.shutdown();
});

test("without details, every field is still found from the summary message", () => {
  const error = new CmsError("validation", "2 fields need attention: Cover image is required; Published at is required.");
  assert.deepEqual(fieldsOfError(articles, error), [
    { field: "coverImage", message: "Cover image is required." },
    { field: "publishedAt", message: "Published at is required." }
  ]);
});

test("a refused plain save (duplicate slug) is a field error, not a retried failure; undoing it clears it (F3)", async () => {
  const backend: Backend = {
    rows: [record({ title: "T", slug: "t" }), record({ title: "U", slug: "taken" }, null, "r2")],
    deleted: [],
    saveError: (next) => (next.values.slug === "taken" ? new CmsError("validation", "Slug must be unique: “taken” is already used.", { details: { field: "slug" } }) : null)
  };
  const { controller, session } = await open(backend);
  session.updateValue("slug", "taken");
  assert.equal(await session.flush(), false);
  let view = controller.views.session(controller.store.get());
  assert.equal(view.saveIssueKind, "invalid");
  assert.deepEqual(view.fieldErrors, [{ field: "slug", message: "Slug must be unique: “taken” is already used." }]);
  assert.equal(saveStateOf(view).label, "Not saved");
  assert.equal(view.autosave.retryInMs, null, "no automatic retry");
  const copy = describeSaveIssue(view.saveIssueKind, view.saveIssue!, true);
  assert.ok(!/retried/.test(copy) && copy.startsWith("Slug must be unique"), copy);
  // Put the saved slug back: nothing is dirty, so the failure is no longer true.
  session.updateValue("slug", "t");
  assert.deepEqual(controller.views.session(controller.store.get()).fieldErrors, [], "editing the field drops its inline error");
  assert.equal(await session.flush(), true);
  view = controller.views.session(controller.store.get());
  assert.equal(view.saveIssue, null, "the stale error clears");
  assert.equal(view.autosave.phase, "idle");
  assert.equal(saveStateOf(view).label, "Saved");
  await session.shutdown();
});

test("save-failure copy is punctuated: \"Couldn't save: {message}. …\" (UX-12)", () => {
  assert.equal(describeSaveIssue("failed", "Simulated failure", true), "Simulated failure. Your changes are kept here and will be retried.");
  assert.equal(describeSaveIssue("failed", "The API is unavailable right now. Try again shortly.", true), "The API is unavailable right now. Try again shortly. Your changes are kept here and will be retried.");
});

test("a New record left untouched is removed; an edited one is kept (UX-21)", async () => {
  const backend: Backend = { rows: [record({ title: "Existing", slug: "existing" })], deleted: [] };
  const { session, controller } = workspace(backend);
  controller.actions.collections.load();
  await tick();
  await session.create();
  const untouched = controller.store.get().session.selectedId!;
  session.select(null);
  await tick();
  assert.deepEqual(backend.deleted, [untouched], "the never-edited empty record is deleted on leaving");
  await session.create();
  const edited = controller.store.get().session.selectedId!;
  session.updateValue("title", "Keep me");
  assert.equal(await session.flush(), true);
  session.select(null);
  await tick();
  assert.ok(!backend.deleted.includes(edited), "an edited record is kept");
  assert.equal(session.peekReturnFocus(), edited, "the table will focus the row just left");
});

test("a payment opens in place of a record, and leaving it returns to its row", async () => {
  const { controller, session } = await open({ rows: [record({ title: "One", slug: "one" }, null, "a")], deleted: [] }, "a");
  const opened = () => {
    const { paymentId, selectedId } = controller.store.get().session;
    return { paymentId, selectedId };
  };
  session.openPayment("p");
  assert.deepEqual(opened(), { paymentId: "p", selectedId: null });
  assert.equal(await session.flush(), true, "there is nothing to save");
  session.select(null);
  assert.equal(opened().paymentId, null);
  assert.equal(session.peekReturnFocus(), "p");
  session.openPayment("p");
  session.select("a");
  assert.deepEqual(opened(), { paymentId: null, selectedId: "a" });
});

test("delete confirms with a notice and returns focus to the neighbouring row (UX-26, UX-01)", async () => {
  const backend: Backend = { rows: [record({ title: "One", slug: "one" }, null, "a"), record({ title: "Two", slug: "two" }, null, "b"), record({ title: "Three", slug: "three" }, null, "c")], deleted: [] };
  const { controller, list, session } = await open(backend, "b");
  await list.deleteRecords(["b"]);
  assert.equal(controller.store.get().notice, "Deleted “Two”");
  assert.equal(controller.store.get().session.selectedId, null);
  assert.ok(["a", "c"].includes(session.peekReturnFocus() ?? ""), "focus lands on a neighbour, not <body>");
  await list.deleteRecords(["a", "c"]);
  assert.equal(controller.store.get().notice, "Deleted 2 articles");
});

test("a refused bulk change names its records and can go ahead with the others (F5)", async () => {
  const backend: Backend = {
    rows: [record({ title: "Good", slug: "good" }, null, "a"), record({ title: "Bad", slug: "" }, null, "b"), record({ title: "Fine", slug: "fine" }, null, "c")],
    deleted: [],
    statusError: (ids) =>
      ids.includes("b")
        ? new CmsError("validation", "1 item can't be queued: “Bad” — Slug is required.", { details: { records: [{ id: "b", title: "Bad", message: "Slug is required." }] } })
        : null
  };
  const { controller, list } = workspace(backend);
  controller.actions.collections.load();
  await tick();
  list.load("articles");
  await tick();
  await list.updateStatus("queued_to_publish", ["a", "b", "c"]);
  const issue = controller.views.list(controller.store.get()).bulkIssue!;
  assert.deepEqual(issue.records, [{ id: "b", title: "Bad", message: "Slug is required." }]);
  assert.deepEqual(issue.otherIds, ["a", "c"]);
  assert.equal(controller.store.get().error, null, "not a generic 'Something went wrong'");
  await list.updateStatus("queued_to_publish", issue.otherIds);
  assert.equal(controller.views.list(controller.store.get()).bulkIssue, null);
  assert.deepEqual(backend.rows.filter((row) => row.publishStatus === "queued_to_publish").map((row) => row.id), ["a", "c"]);
});

test("a failed load is not an empty collection: it says so, drops the old rows and can be retried (SUQ-1)", async () => {
  let fail = false;
  const rows = [record({ title: "Kept", slug: "kept" })];
  const authors = { ...articles, id: "authors", label: "Authors" } as CmsCollectionSummary;
  const data = {
    listCollections: async () => [articles, authors],
    listRecords: async () => {
      if (fail) throw new CmsError("unavailable", "The service is unavailable.");
      return { records: structuredClone(rows), total: rows.length };
    }
  } as unknown as CmsDataAdapter;
  const controller = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  const { collections, list } = controller.actions;
  const view = () => controller.views.list(controller.store.get());
  collections.load();
  await tick();
  list.load("articles");
  await tick();
  assert.equal(view().records.length, 1);

  fail = true;
  collections.select("authors");
  list.load("authors");
  await tick();
  assert.equal(view().isLoading, false);
  assert.ok(view().loadError, "the failure is kept on the list");
  assert.deepEqual(view().records, [], "the last collection's rows never stand in for this one's");

  fail = false;
  list.retryLoad();
  assert.equal(view().loadError, null);
  assert.equal(view().isLoading, true);
  await tick();
  assert.equal(view().records.length, 1);
  assert.equal(view().loadError, null);
});
