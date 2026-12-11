import assert from "node:assert/strict";
import { test } from "node:test";
import type { CmsCollectionSummary, CmsDataAdapter, CmsRecord, CmsStorageAdapter } from "../src/cms/types";
import { createWorkspaceController } from "../src/workspace/controller";
import { selectDraftRecord, selectIsDirty, selectLastSavedRecord } from "../src/workspace/state";

// Session-switch integrity (code review F1, F2, F4, F12). The first three
// tests are the independent reviewer's probes, made into assertions.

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
    { key: "cover", label: "Cover", type: "asset" }
  ],
  listColumns: [],
  count: 2,
  queuedCount: 0
} as unknown as CmsCollectionSummary;

test("Duplicate with an edit still inside the autosave debounce saves the original first (F1)", async () => {
  const rows: CmsRecord[] = [{ id: "r1", publishStatus: "draft", createdAt: "c", modifiedAt: "v1", values: { title: "Old", slug: "old" }, liveValues: null }];
  let saves = 0;
  const data = {
    listCollections: async () => [articles],
    listRecords: async () => ({ records: structuredClone(rows), total: rows.length }),
    getRecord: async (_c: string, id: string) => structuredClone(rows.find((row) => row.id === id)!),
    createRecord: async (_c: string, values: Record<string, unknown> = {}) => {
      const created = { id: "copy0", publishStatus: "not_published", createdAt: "c", modifiedAt: "v1", values, liveValues: null } as CmsRecord;
      rows.push(structuredClone(created));
      return created;
    },
    saveRecord: async (_c: string, record: CmsRecord) => {
      saves++;
      const row = rows.find((item) => item.id === record.id)!;
      Object.assign(row, { values: { ...record.values }, modifiedAt: `v${saves + 1}` });
      return structuredClone(row);
    }
  } as unknown as CmsDataAdapter;
  const controller = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  const session = controller.actions.session;
  controller.actions.collections.load();
  await tick();
  session.select("r1");
  session.load("articles", "r1");
  await tick();
  session.updateValue("title", "New title"); // e.g. a drag-reorder or upload landing without editor focus
  await session.duplicate();
  await tick();
  await new Promise((resolve) => setTimeout(resolve, 1200));
  assert.equal(rows[0].values.title, "New title", "the original keeps its edit");
  assert.equal(rows[1]?.values.title, "New title (copy)", "the copy is made from the saved original");
  assert.equal(controller.store.get().session.selectedId, "copy0");
});

test("Duplicate is abandoned when saving the original fails, so nothing is dropped (F1)", async () => {
  const rows: CmsRecord[] = [{ id: "r1", publishStatus: "draft", createdAt: "c", modifiedAt: "v1", values: { title: "Old", slug: "old" }, liveValues: null }];
  let creates = 0;
  const data = {
    listCollections: async () => [articles],
    listRecords: async () => ({ records: structuredClone(rows), total: rows.length }),
    getRecord: async (_c: string, id: string) => structuredClone(rows.find((row) => row.id === id)!),
    createRecord: async () => {
      creates++;
      return {} as CmsRecord;
    },
    saveRecord: async () => {
      throw new Error("offline");
    }
  } as unknown as CmsDataAdapter;
  const controller = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  const session = controller.actions.session;
  controller.actions.collections.load();
  await tick();
  session.select("r1");
  session.load("articles", "r1");
  await tick();
  session.updateValue("title", "Unsaved");
  await session.duplicate();
  assert.equal(creates, 0, "no copy while the original's edit is unsaved");
  assert.equal(controller.store.get().session.selectedId, "r1", "the original stays open");
  assert.equal(selectDraftRecord(controller.store.get())?.values.title, "Unsaved");
  session.select(null);
});

test("reopening a record whose save is still in flight shows the saved version and never writes the old one back (F1)", async () => {
  let version = 1;
  const stored: CmsRecord = { id: "r1", publishStatus: "draft", createdAt: "c", modifiedAt: "v1", values: { title: "Old" }, liveValues: null };
  const other: CmsRecord = { id: "r2", publishStatus: "draft", createdAt: "c", modifiedAt: "v1", values: { title: "Other" }, liveValues: null };
  let release!: () => void;
  let hold: Promise<void> | null = null;
  const data = {
    listCollections: async () => [articles],
    listRecords: async () => ({ records: [structuredClone(stored), structuredClone(other)], total: 2 }),
    getRecord: async (_c: string, id: string) => structuredClone(id === "r1" ? stored : other),
    saveRecord: async (_c: string, record: CmsRecord, options?: { expectedModifiedAt?: string }) => {
      if (hold) await hold;
      if (options?.expectedModifiedAt && options.expectedModifiedAt !== stored.modifiedAt) throw new Error("conflict");
      version += 1;
      Object.assign(stored, { values: { ...record.values }, modifiedAt: `v${version}` });
      return structuredClone(stored);
    }
  } as unknown as CmsDataAdapter;
  const controller = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  const session = controller.actions.session;
  controller.actions.collections.load();
  await tick();
  session.select("r1");
  session.load("articles", "r1");
  await tick();

  session.updateValue("title", "Typed by the editor");
  hold = new Promise((resolve) => {
    release = () => {
      hold = null;
      resolve();
    };
  });
  void session.flush(); // blur-flush: PUT in flight
  await tick();

  // Leave without waiting, then reopen r1 while the PUT is still held.
  session.select("r2");
  session.load("articles", "r2");
  await tick();
  session.select("r1");
  session.load("articles", "r1");
  await tick();
  assert.equal(selectDraftRecord(controller.store.get()), null, "the reopened record is not shown from a pre-save read");

  release();
  await tick();
  await tick();
  const state = controller.store.get();
  assert.equal(selectDraftRecord(state)?.values.title, "Typed by the editor", "the reopened session shows the saved edit");
  assert.equal(selectLastSavedRecord(state)?.modifiedAt, "v2");
  assert.equal(selectIsDirty(state), false);
  assert.equal(await session.flush(), true);
  assert.equal(stored.values.title, "Typed by the editor", "the typed edit survives on the server");
});

function uploadHarness() {
  const rows: CmsRecord[] = [
    { id: "r1", publishStatus: "draft", createdAt: "c", modifiedAt: "v1", values: { title: "A", cover: "" }, liveValues: null },
    { id: "r2", publishStatus: "draft", createdAt: "c", modifiedAt: "v1", values: { title: "B", cover: "" }, liveValues: null }
  ];
  const pending: Array<() => void> = [];
  const data = {
    listCollections: async () => [articles],
    listRecords: async () => ({ records: structuredClone(rows), total: 2 }),
    getRecord: async (_c: string, id: string) => structuredClone(rows.find((row) => row.id === id)!),
    saveRecord: async (_c: string, record: CmsRecord) => {
      const row = rows.find((item) => item.id === record.id)!;
      Object.assign(row, { values: { ...record.values }, modifiedAt: `${row.modifiedAt}+` });
      return structuredClone(row);
    }
  } as unknown as CmsDataAdapter;
  const storage = {
    uploadAsset: async (_c: string, _f: string, file: File) => {
      await new Promise<void>((resolve) => pending.push(resolve));
      return { path: "p", url: `https://cdn/${file.name}`, fileName: file.name, size: 1 };
    }
  } as CmsStorageAdapter;
  const controller = createWorkspaceController({ data, storage });
  const cover = articles.fields[2] as never;
  return { rows, pending, controller, session: controller.actions.session, cover };
}

test("leaving during an upload waits for it and saves it with the record (F2)", async () => {
  const { rows, pending, controller, session, cover } = uploadHarness();
  controller.actions.collections.load();
  await tick();
  session.select("r1");
  session.load("articles", "r1");
  await tick();
  void session.uploadAsset(cover, new File(["x"], "x.pdf"));
  await tick();
  assert.equal(controller.views.session(controller.store.get()).uploadingField, "cover", "the guard can see the upload");
  // The navigation guard flushes before leaving: the flush must wait for the upload.
  let flushed: boolean | null = null;
  void session.flush().then((result) => {
    flushed = result;
  });
  await tick();
  assert.equal(flushed, null, "the flush waits while the upload is in progress");
  pending.shift()!();
  await tick();
  await tick();
  assert.equal(flushed, true);
  assert.equal(rows[0].values.cover, "https://cdn/x.pdf", "the finished upload was saved, not dropped");
});

test("an upload that finishes after an unguarded switch is reported, and never clears another record's flag (F2)", async () => {
  const { rows, pending, controller, session, cover } = uploadHarness();
  controller.actions.collections.load();
  await tick();
  session.select("r1");
  session.load("articles", "r1");
  await tick();
  void session.uploadAsset(cover, new File(["x"], "first.pdf"));
  await tick();
  session.select("r2");
  session.load("articles", "r2");
  await tick();
  assert.equal(controller.views.session(controller.store.get()).uploadingField, null, "r1's upload is not r2's");
  void session.uploadAsset(cover, new File(["y"], "second.pdf"));
  await tick();
  pending.shift()!(); // r1's upload finishes while r2 is open
  await tick();
  assert.equal(controller.views.session(controller.store.get()).uploadingField, "cover", "r1's cleanup leaves r2's upload flag alone");
  assert.match(controller.store.get().error ?? "", /first\.pdf.*not added/, "the dropped upload is reported, not silent");
  assert.equal(rows[0].values.cover, "");
  pending.shift()!();
  await tick();
  assert.equal(controller.views.session(controller.store.get()).uploadingField, null);
  assert.equal(selectDraftRecord(controller.store.get())?.values.cover, "https://cdn/second.pdf");
  await session.shutdown();
});

test("shutdown makes a final flush and then stops the backoff timers (F4)", async () => {
  let attempts = 0;
  const data = {
    listCollections: async () => [articles],
    listRecords: async () => ({ records: [], total: 0 }),
    getRecord: async () => ({ id: "r1", publishStatus: "draft", createdAt: "c", modifiedAt: "v1", values: { title: "A" }, liveValues: null }),
    saveRecord: async () => {
      attempts++;
      throw new Error("offline");
    }
  } as unknown as CmsDataAdapter;
  const controller = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  const session = controller.actions.session;
  controller.actions.collections.load();
  await tick();
  session.select("r1");
  session.load("articles", "r1");
  await tick();
  session.updateValue("title", "Edited");
  assert.equal(await session.flush(), false); // fails; a backoff retry is now scheduled
  await session.shutdown();
  const afterShutdown = attempts;
  assert.equal(afterShutdown, 2, "the shutdown made one last attempt");
  await new Promise((resolve) => setTimeout(resolve, 2600));
  assert.equal(attempts, afterShutdown, "no retry after the workspace is gone");
});

test("a failed record fetch is shown with Retry instead of loading forever (F12)", async () => {
  let fail = true;
  const data = {
    listCollections: async () => [articles],
    listRecords: async () => ({ records: [], total: 0 }),
    getRecord: async () => {
      if (fail) throw new Error("The API is unavailable right now.");
      return { id: "r1", publishStatus: "draft", createdAt: "c", modifiedAt: "v1", values: { title: "A" }, liveValues: null };
    }
  } as unknown as CmsDataAdapter;
  const controller = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  const session = controller.actions.session;
  controller.actions.collections.load();
  await tick();
  session.select("r1");
  session.load("articles", "r1");
  await tick();
  assert.match(controller.views.session(controller.store.get()).loadError ?? "", /unavailable/);
  const attemptBefore = controller.store.get().session.loadAttempt;
  session.retryLoad();
  assert.equal(controller.views.session(controller.store.get()).loadError, null);
  assert.equal(controller.store.get().session.loadAttempt, attemptBefore + 1, "Retry asks the provider to fetch again");
  fail = false;
  session.load("articles", "r1");
  await tick();
  assert.equal(controller.views.session(controller.store.get()).record?.values.title, "A");
});

// --- Explicit-save ("data") collections: final review N1 -------------------
// Discount codes and product reviews never autosave. Leaving a dirty record by
// Duplicate or New must not drop its edits: the UI routes both through the
// navigation guard (Discard / Cancel); the session itself never leaves a
// dirty explicit-save record either.

const discountCodes = {
  id: "discount-codes",
  label: "Discount codes",
  mode: "data",
  titleField: "code",
  fields: [
    { key: "code", label: "Code", type: "text", unique: true },
    { key: "amount", label: "Amount", type: "number" }
  ],
  listColumns: [],
  count: 1,
  queuedCount: 0
} as unknown as CmsCollectionSummary;

function explicitSaveBackend() {
  const rows: CmsRecord[] = [{ id: "d1", publishStatus: "draft", createdAt: "c", modifiedAt: "v1", values: { code: "SPRING", amount: 10 }, liveValues: null }];
  let created = 0;
  const data = {
    listCollections: async () => [discountCodes],
    listRecords: async () => ({ records: structuredClone(rows), total: rows.length }),
    getRecord: async (_c: string, id: string) => structuredClone(rows.find((row) => row.id === id)!),
    importRecords: async (_c: string, list: Array<Record<string, unknown>>) => {
      const made = list.map((values) => ({ id: `copy${++created}`, publishStatus: "draft", createdAt: "c", modifiedAt: "v1", values, liveValues: null }) as CmsRecord);
      rows.push(...structuredClone(made));
      return made;
    },
    createRecord: async (_c: string, values: Record<string, unknown> = {}) => {
      const record = { id: `new${++created}`, publishStatus: "draft", createdAt: "c", modifiedAt: "v1", values, liveValues: null } as CmsRecord;
      rows.push(structuredClone(record));
      return record;
    },
    saveRecord: async () => {
      throw new Error("an explicit-save record is never saved behind the editor's back");
    }
  } as unknown as CmsDataAdapter;
  return { data, rows };
}

async function openDirtyDiscountCode() {
  const { data, rows } = explicitSaveBackend();
  const controller = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  const session = controller.actions.session;
  controller.actions.collections.load();
  await tick();
  session.select("d1");
  session.load("discount-codes", "d1");
  await tick();
  assert.equal(controller.meta.session.autosaves(), false, "discount codes save explicitly");
  session.updateValue("code", "SPRING15");
  session.updateValue("amount", 15);
  assert.equal(selectIsDirty(controller.store.get()), true);
  return { controller, rows, session };
}

test("Duplicate never leaves a dirty explicit-save record (N1)", async () => {
  const { controller, rows, session } = await openDirtyDiscountCode();
  await session.duplicate();
  await tick();
  const state = controller.store.get();
  assert.equal(state.session.selectedId, "d1", "still on the original");
  assert.equal(rows.length, 1, "no copy was made from unsaved values");
  assert.equal(selectDraftRecord(state)?.values.code, "SPRING15", "the typed code is kept");
  assert.equal(selectDraftRecord(state)?.values.amount, 15);
  assert.match(state.error ?? "", /save or discard/i, "says why nothing happened");
});

test("after Discard, Duplicate copies the saved explicit-save record (N1)", async () => {
  const { controller, rows, session } = await openDirtyDiscountCode();
  session.discard(); // the guard's "Discard" choice
  await session.duplicate();
  await tick();
  const state = controller.store.get();
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[1].values, { code: "", amount: 10 }, "the copy is made from the saved values; the unique code is blanked");
  assert.equal(state.session.selectedId, rows[1].id, "the copy is open");
  assert.equal(rows[0].values.code, "SPRING", "the original is untouched");
});

test("New never leaves a dirty explicit-save record (N1)", async () => {
  const { controller, rows, session } = await openDirtyDiscountCode();
  await session.create();
  await tick();
  const state = controller.store.get();
  assert.equal(state.session.selectedId, "d1", "still on the original");
  assert.equal(rows.length, 1, "nothing was created");
  assert.equal(selectDraftRecord(state)?.values.code, "SPRING15", "the typed code is kept");
});

// --- Publish site while typing: final review N2 -----------------------------

test("typing during Publish site never causes a self-inflicted conflict (N2)", async () => {
  let clock = 1;
  const rows: CmsRecord[] = [{ id: "r1", publishStatus: "queued_to_publish", createdAt: "c", modifiedAt: "m1", values: { title: "Queued", slug: "queued" }, liveValues: null }];
  const data = {
    listCollections: async () => [articles],
    listRecords: async () => ({ records: structuredClone(rows), total: rows.length }),
    getRecord: async (_c: string, id: string) => structuredClone(rows.find((row) => row.id === id)!),
    // Server semantics (collection-engine.ts): optimistic concurrency; publishing bumps modifiedAt.
    saveRecord: async (_c: string, record: CmsRecord, options?: { expectedModifiedAt?: string }) => {
      const row = rows.find((item) => item.id === record.id)!;
      if (options?.expectedModifiedAt !== undefined && options.expectedModifiedAt !== row.modifiedAt) {
        throw Object.assign(new Error("Conflict"), { code: "conflict", name: "CmsError" });
      }
      Object.assign(row, { values: { ...record.values }, publishStatus: record.publishStatus, modifiedAt: `m${++clock}` });
      return structuredClone(row);
    },
    publishQueued: async () => {
      for (const row of rows) {
        if (row.publishStatus === "queued_to_publish") Object.assign(row, { publishStatus: "published", liveValues: { ...row.values }, modifiedAt: `m${++clock}` });
      }
      return { published: 1 };
    }
  } as unknown as CmsDataAdapter;
  const controller = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  const session = controller.actions.session;
  controller.actions.collections.load();
  await tick();
  session.select("r1");
  session.load("articles", "r1");
  await tick();
  const publishing = data.publishQueued();
  session.updateValue("title", "Queued, edited while publishing"); // a keystroke during the publish request
  await publishing;
  await controller.actions.list.refresh(); // the workspace refreshes after publishing
  await new Promise((resolve) => setTimeout(resolve, 1300)); // the autosave debounce fires
  const state = controller.store.get();
  assert.equal(state.session.hasConflict, false, "no conflict with our own publish");
  assert.equal(state.session.saveIssue, null);
  assert.equal(rows[0].values.title, "Queued, edited while publishing", "the edit was saved");
  assert.ok(rows[0].liveValues, "the publish stands");
});

test("refresh still leaves a dirty record alone when someone else changed its content (N2)", async () => {
  const rows: CmsRecord[] = [{ id: "r1", publishStatus: "draft", createdAt: "c", modifiedAt: "m1", values: { title: "Mine", slug: "mine" }, liveValues: null }];
  const data = {
    listCollections: async () => [articles],
    listRecords: async () => ({ records: structuredClone(rows), total: rows.length }),
    getRecord: async (_c: string, id: string) => structuredClone(rows.find((row) => row.id === id)!),
    saveRecord: async () => {
      throw Object.assign(new Error("Conflict"), { code: "conflict", name: "CmsError" });
    }
  } as unknown as CmsDataAdapter;
  const controller = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  const session = controller.actions.session;
  controller.actions.collections.load();
  await tick();
  session.select("r1");
  session.load("articles", "r1");
  await tick();
  session.updateValue("title", "Mine, edited");
  Object.assign(rows[0], { values: { title: "Theirs", slug: "mine" }, modifiedAt: "m2" }); // a real concurrent edit
  await controller.actions.list.refresh();
  const state = controller.store.get();
  assert.equal(selectLastSavedRecord(state)?.modifiedAt, "m1", "the baseline is not moved past someone else's edit");
  assert.equal(selectDraftRecord(state)?.values.title, "Mine, edited");
  session.discard();
});
