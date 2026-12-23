import assert from "node:assert/strict";
import { test } from "node:test";
import { CmsError } from "@three-acts/authoring/cms";
import type { CmsCollectionSummary, CmsDataAdapter, CmsRecord, CmsStorageAdapter } from "../src/cms/types";
import { createWorkspaceController } from "../src/workspace/controller";
import { selectIsDirty, selectLastSavedRecord } from "../src/workspace/state";
import { fieldOfError } from "../src/workspace/record-session";
import { saveStateOf } from "../src/components/editor/save-state";
import { setEditorLocked } from "../src/auth/editor-lock";

const flushMicrotasks = async () => {
  for (let index = 0; index < 20; index++) await Promise.resolve();
};

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const collection = {
  id: "articles",
  label: "Articles",
  mode: "editorial",
  titleField: "title",
  fields: [
    { key: "title", label: "Title", type: "text" },
    { key: "gallery", label: "Gallery", type: "text" },
    { key: "publishedAt", label: "Published at", type: "datetime", required: true },
    { key: "published", label: "Published", type: "boolean" },
    { key: "slug", label: "Slug", type: "slug" },
    { key: "previousSlugs", label: "Redirect old addresses", type: "text" }
  ],
  listColumns: [],
  count: 1,
  queuedCount: 0
} as unknown as CmsCollectionSummary;

/**
 * An in-memory API with the publish model's save rules and optimistic
 * concurrency. `getRecord` snapshots at call time, so a held read is stale.
 */
function fakeBackend(options: { validationDetails?: boolean } = {}) {
  let version = 1;
  const stored: CmsRecord = { id: "r1", publishStatus: "published", createdAt: "c", modifiedAt: "v1", values: { title: "Live", gallery: '[{"src":"/a.jpg"}]' }, liveValues: { title: "Live", gallery: '[{"src":"/a.jpg"}]' } };
  const clone = (record: CmsRecord): CmsRecord => structuredClone(record);
  const sameAsLive = (values: CmsRecord["values"], live: CmsRecord["values"]) => Object.keys({ ...values, ...live }).every((key) => (values[key] ?? "") === (live[key] ?? ""));
  const backendOptions = options;
  const extraRecords: CmsRecord[] = [];
  const control = { holdGet: null as Promise<void> | null, holdSave: null as Promise<void> | null, holdCreate: null as Promise<void> | null, holdList: null as Promise<void> | null, missing: false, failSave: false, inFlight: 0, maxInFlight: 0, saves: [] as CmsRecord[] };
  const data = {
    listCollections: async () => [collection],
    listRecords: async () => {
      if (control.holdList) await control.holdList;
      return { records: [clone(stored), ...extraRecords.map(clone)], total: 1 + extraRecords.length };
    },
    getRecord: async (_collectionId: string, id: string) => {
      const current = [stored, ...extraRecords].find((record) => record.id === id);
      if (!current) throw new CmsError("not_found", `Unknown record: ${id}`);
      const snapshot = clone(current);
      if (control.holdGet) await control.holdGet;
      return snapshot;
    },
    createRecord: async (_collectionId: string, values: Record<string, unknown> = {}) => {
      if (control.holdCreate) await control.holdCreate;
      const created = { id: "copy-1", publishStatus: "not_published", createdAt: "c", modifiedAt: "v1", values: { ...values }, liveValues: null } as CmsRecord;
      extraRecords.push(created);
      return clone(created);
    },
    saveRecord: async (_collectionId: string, record: CmsRecord, options?: { expectedModifiedAt?: string }) => {
      control.inFlight += 1;
      control.maxInFlight = Math.max(control.maxInFlight, control.inFlight);
      control.saves.push(clone(record));
      try {
        if (control.holdSave) await control.holdSave;
        await flushMicrotasks();
        if (control.failSave) throw new Error("offline");
        const target = [stored, ...extraRecords].find((item) => item.id === record.id);
        if (!target || (control.missing && target.id === stored.id)) throw new CmsError("not_found", `Unknown record: ${record.id}`);
        if (options?.expectedModifiedAt && options.expectedModifiedAt !== target.modifiedAt) throw new CmsError("conflict", "changed elsewhere");
        // Required fields gate queueing, not drafting.
        if (record.publishStatus === "queued_to_publish" && !record.values.publishedAt) {
          throw new CmsError("validation", "Published at is required.", backendOptions.validationDetails === false ? undefined : { details: { field: "publishedAt" } });
        }
        const live = target.liveValues ?? null;
        let status = record.publishStatus;
        if (status === "published" && !(live && sameAsLive(record.values, live))) status = "draft";
        else if (status === "draft" && live && sameAsLive(record.values, live)) status = "published";
        version += 1;
        Object.assign(target, { publishStatus: status, values: { ...record.values }, modifiedAt: `v${version}` });
        return clone(target);
      } finally {
        control.inFlight -= 1;
      }
    }
  } as unknown as CmsDataAdapter;
  const storage = { uploadAsset: async () => ({ path: "", url: "", fileName: "", size: 0 }) } as CmsStorageAdapter;
  return { data, storage, control, stored, extraRecords };
}

async function openRecord(options: { validationDetails?: boolean } = {}) {
  const backend = fakeBackend(options);
  const controller = createWorkspaceController(backend);
  controller.actions.collections.load();
  await flushMicrotasks();
  controller.actions.session.select("r1");
  controller.actions.session.load("articles", "r1");
  await flushMicrotasks();
  assert.equal(controller.views.session(controller.store.get()).record?.id, "r1");
  return { ...backend, controller, session: controller.actions.session };
}

test("a clean record can still change status after authentication", async () => {
  const { session, control } = await openRecord();
  setEditorLocked(true);
  setEditorLocked(false);
  assert.equal(await session.changeStatus("not_published"), true);
  assert.equal(control.saves.length, 1);
});

test("a pending 401 keeps the draft dirty until the editor retries after authentication", async (t) => {
  t.after(() => setEditorLocked(false));
  const { data, controller, session, control } = await openRecord();
  const hold = deferred();
  const save = data.saveRecord;
  let attempts = 0;
  data.saveRecord = async (...args) => {
    attempts++;
    if (attempts > 1) return save(...args);
    await hold.promise;
    throw new CmsError("unauthorized", "Sign in again.", { status: 401 });
  };
  session.updateValue("title", "Before expiry");
  const pending = session.save();
  await flushMicrotasks();
  assert.equal(attempts, 1);
  session.updateValue("title", "Still working");
  setEditorLocked(true);
  hold.resolve();
  assert.equal(await pending, false);
  assert.equal(await session.flush(), false);
  setEditorLocked(false);
  const beforeBlur = controller.store.get().session.autosave;
  assert.equal(await session.flush(), false);
  assert.equal(controller.store.get().session.autosave, beforeBlur, "blurring a field must keep Retry mounted");
  const view = controller.views.session(controller.store.get());
  assert.equal(view.record?.values.title, "Still working");
  assert.equal(view.isDirty, true);
  assert.equal(view.saveIssueKind, "session");
  assert.equal(view.autosave.retryInMs, null);
  assert.equal(attempts, 1);
  assert.equal(await session.retry(), true);
  assert.equal(control.saves.length, 1);
  assert.equal(attempts, 2);
  assert.equal(selectIsDirty(controller.store.get()), false);
});

test("a refresh read that resolves after an autosave never regresses the saved baseline", async () => {
  const { controller, control, session } = await openRecord();
  session.updateValue("title", "Draft 1");
  assert.equal(await session.flush(), true);
  assert.equal(selectLastSavedRecord(controller.store.get())?.modifiedAt, "v2");

  // Publish refresh starts and its record read is held (snapshot = v2) ...
  const hold = deferred();
  control.holdGet = hold.promise;
  const refreshing = controller.actions.list.refresh();
  await flushMicrotasks();
  // ... meanwhile the editor keeps typing and autosave lands v3.
  session.updateValue("title", "Draft 2");
  assert.equal(await session.flush(), true);
  hold.resolve();
  await refreshing;

  const state = controller.store.get();
  assert.equal(selectLastSavedRecord(state)?.modifiedAt, "v3", "the newer save stays the baseline");
  assert.equal(selectIsDirty(state), false, "nothing looks unsaved");
  assert.equal(await session.flush(), true, "no false conflict on the next save");
  assert.equal(state.session.hasConflict, false);
  assert.equal(controller.views.session(controller.store.get()).record?.values.title, "Draft 2");
});

test("revert to live restores every field (including JSON) and lets the API return it to published", async () => {
  const { controller, control, session } = await openRecord();
  session.updateValue("title", "Edited");
  session.updateValue("gallery", '[{"src":"/b.jpg"},{"src":"/a.jpg"}]');
  session.updateValue("extra", "only in the draft");
  assert.equal(await session.flush(), true);
  assert.equal(controller.views.session(controller.store.get()).record?.publishStatus, "draft");
  assert.equal(controller.views.session(controller.store.get()).differsFromLive, true);

  assert.equal(await session.revertToLive(), true);
  const sent = control.saves.at(-1)!;
  assert.equal(sent.publishStatus, "draft", "clients never send published");
  assert.deepEqual(sent.values, { title: "Live", gallery: '[{"src":"/a.jpg"}]', extra: null });
  const view = controller.views.session(controller.store.get());
  assert.equal(view.record?.publishStatus, "published");
  assert.equal(view.differsFromLive, false);
  assert.equal(view.isDirty, false);
});

test("revert from queued takes the server status and removes the record from its queue", async () => {
  const { controller, control, session, stored } = await openRecord();
  session.updateValue("publishedAt", "2026-11-06T10:00:00.000Z");
  session.updateValue("title", "Queued edit");
  assert.equal(await session.flush(), true);
  assert.equal(await session.changeStatus("queued_to_publish"), true);
  assert.equal(stored.publishStatus, "queued_to_publish");

  assert.equal(await session.revertToLive(), true);
  assert.equal(control.saves.at(-1)?.publishStatus, "draft");
  const view = controller.views.session(controller.store.get());
  assert.equal(stored.publishStatus, "published");
  assert.equal(view.record?.publishStatus, "published");
  assert.equal(view.differsFromLive, false);
  assert.equal(view.isDirty, false);
});

/** Lets every save that an action started finish, including a status change after it. */
async function settle(session: Awaited<ReturnType<typeof openRecord>>["session"]) {
  for (let round = 0; round < 4; round++) {
    await flushMicrotasks();
    await session.flush();
  }
}

const viewOf = (controller: Awaited<ReturnType<typeof openRecord>>["controller"]) => controller.views.session(controller.store.get());

/** An item in the queue whose only change is its date. */
async function openQueued() {
  const opened = await openRecord();
  opened.stored.liveValues = { ...opened.stored.liveValues, publishedAt: "2026-11-01T10:00:00.000Z" };
  await opened.session.reload();
  opened.session.updateValue("publishedAt", "2026-11-06T10:00:00.000Z");
  assert.equal(await opened.session.changeStatus("queued_to_publish"), true);
  return opened;
}

test("resetting one field restores only that field and saves", async () => {
  const { controller, session, stored } = await openRecord();
  session.updateValue("title", "Edited");
  session.updateValue("gallery", '[{"src":"/b.jpg"}]');
  assert.equal(await session.flush(), true);

  const reset = session.resetField("title");
  assert.equal(reset?.otherChanges, 1);
  assert.equal(viewOf(controller).record?.values.title, "Live", "the editor shows the live value at once");
  assert.equal(await session.flush(), true);
  assert.equal(stored.publishStatus, "draft", "the gallery still has a change");
  assert.deepEqual(stored.values, { title: "Live", gallery: '[{"src":"/b.jpg"}]' });
  assert.equal(session.resetField("title"), null, "a field that matches has nothing to reset");

  reset?.undo();
  assert.equal(await session.flush(), true);
  assert.equal(stored.values.title, "Edited");
  assert.equal(stored.values.gallery, '[{"src":"/b.jpg"}]');
});

test("a reset clears a value the live version never had, and works before the edit is saved", async () => {
  const { controller, session, stored } = await openRecord();
  session.updateValue("publishedAt", "2026-11-06T10:00:00.000Z");
  assert.equal(session.resetField("publishedAt")?.otherChanges, 0);
  assert.equal(await session.flush(), true);
  assert.equal(stored.values.publishedAt ?? null, null);
  assert.equal(stored.publishStatus, "published", "the last change is gone");
  assert.equal(viewOf(controller).isDirty, false);
});

test("resetting the last change of a queued item takes it out of the queue, and Undo puts it back", async () => {
  const { controller, session, stored } = await openQueued();
  assert.equal(stored.publishStatus, "queued_to_publish");

  const reset = session.resetField("publishedAt");
  assert.equal(await session.flush(), true);
  assert.equal(stored.publishStatus, "published");
  assert.equal(viewOf(controller).record?.publishStatus, "published");

  reset?.undo();
  await settle(session);
  assert.equal(stored.values.publishedAt, "2026-11-06T10:00:00.000Z");
  assert.equal(stored.publishStatus, "queued_to_publish");
});

test("a queued item keeps its place while another field still has a change", async () => {
  const { session, stored } = await openRecord();
  session.updateValue("publishedAt", "2026-11-06T10:00:00.000Z");
  session.updateValue("title", "Queued edit");
  assert.equal(await session.changeStatus("queued_to_publish"), true);
  assert.equal(session.resetField("title")?.otherChanges, 1);
  assert.equal(await session.flush(), true);
  assert.equal(stored.publishStatus, "queued_to_publish");
  assert.equal(stored.values.title, "Live");
});

test("Undo never queues an edit made after the reset", async () => {
  const { session, stored } = await openQueued();
  const reset = session.resetField("publishedAt");
  assert.equal(await session.flush(), true);
  session.updateValue("title", "Written later");
  reset?.undo();
  await settle(session);
  assert.equal(stored.values.title, "Written later");
  assert.equal(stored.values.publishedAt, "2026-11-06T10:00:00.000Z");
  assert.equal(stored.publishStatus, "draft");

  // Nor one that was itself reset: it was never in the queue.
  session.updateValue("publishedAt", "2026-11-01T10:00:00.000Z");
  const later = session.resetField("title");
  await settle(session);
  assert.equal(stored.publishStatus, "published");
  later?.undo();
  await settle(session);
  assert.equal(stored.values.title, "Written later");
  assert.equal(stored.publishStatus, "draft");
});

test("undoing two resets returns the item to the queue in either order", async () => {
  for (const order of [[0, 1], [1, 0]]) {
    const { session, stored } = await openRecord();
    stored.liveValues = { ...stored.liveValues, publishedAt: "2026-11-01T10:00:00.000Z" };
    await session.reload();
    session.updateValue("publishedAt", "2026-11-06T10:00:00.000Z");
    session.updateValue("title", "Queued edit");
    assert.equal(await session.changeStatus("queued_to_publish"), true);
    const resets = [session.resetField("title"), session.resetField("publishedAt")];
    await settle(session);
    assert.equal(stored.publishStatus, "published");
    for (const index of order) {
      resets[index]?.undo();
      await settle(session);
    }
    assert.equal(stored.values.title, "Queued edit");
    assert.equal(stored.values.publishedAt, "2026-11-06T10:00:00.000Z");
    assert.equal(stored.publishStatus, "queued_to_publish", `undone in order ${order.join()}`);
  }
});

test("a reset that failed to save still takes the item out of the queue when it is retried", async () => {
  const { control, session, stored } = await openQueued();
  control.failSave = true;
  session.resetField("publishedAt");
  assert.equal(await session.flush(), false);
  assert.equal(stored.publishStatus, "queued_to_publish");
  control.failSave = false;
  assert.equal(await session.retry(), true);
  assert.equal(stored.publishStatus, "published");
});

test("a reset while the item is still being queued leaves nothing in the queue", async () => {
  const { control, session, stored } = await openRecord();
  stored.liveValues = { ...stored.liveValues, publishedAt: "2026-11-01T10:00:00.000Z" };
  await session.reload();
  session.updateValue("publishedAt", "2026-11-06T10:00:00.000Z");
  assert.equal(await session.flush(), true);
  const hold = deferred();
  control.holdSave = hold.promise;
  const queueing = session.changeStatus("queued_to_publish");
  await flushMicrotasks();
  assert.equal(control.saves.at(-1)?.publishStatus, "queued_to_publish");
  session.resetField("publishedAt");
  hold.resolve();
  assert.equal(await queueing, true);
  await settle(session);
  assert.equal(control.maxInFlight, 1);
  assert.equal(stored.values.publishedAt, "2026-11-01T10:00:00.000Z");
  assert.equal(stored.publishStatus, "published");
});

test("typing back to the live text for a moment keeps the item in the queue", async () => {
  const { session, stored } = await openQueued();
  session.updateValue("publishedAt", "2026-11-01T10:00:00.000Z");
  await settle(session);
  assert.equal(stored.publishStatus, "queued_to_publish");
  session.updateValue("publishedAt", "2026-11-07T10:00:00.000Z");
  await settle(session);
  assert.equal(stored.publishStatus, "queued_to_publish");

  // Nor does an earlier reset, once something else has been edited.
  session.updateValue("title", "Queued edit");
  session.resetField("title");
  session.updateValue("publishedAt", "2026-11-01T10:00:00.000Z");
  await settle(session);
  assert.equal(stored.publishStatus, "queued_to_publish");
});

test("Undo leaves an item a draft when the same change was made again by hand", async () => {
  const { session, stored } = await openQueued();
  session.resetField("publishedAt");
  await settle(session);
  assert.equal(stored.publishStatus, "published");
  session.updateValue("publishedAt", "2026-11-06T10:00:00.000Z");
  await settle(session);
  assert.equal(stored.publishStatus, "draft");
  const reset = session.resetField("publishedAt");
  await settle(session);
  reset?.undo();
  await settle(session);
  assert.equal(stored.values.publishedAt, "2026-11-06T10:00:00.000Z");
  assert.equal(stored.publishStatus, "draft");
});

test("Undo never queues an item that a colleague took out of the queue", async () => {
  const { controller, session, stored } = await openQueued();
  stored.publishStatus = "draft";
  stored.modifiedAt = "colleague";
  session.resetField("publishedAt");
  await settle(session);
  assert.equal(viewOf(controller).hasConflict, true);
  await session.reload();
  const reset = session.resetField("publishedAt");
  await settle(session);
  assert.equal(stored.publishStatus, "published");
  reset?.undo();
  await settle(session);
  assert.equal(stored.publishStatus, "draft");
});

test("Undo never overrides a status chosen while the reset was being saved", async () => {
  const { control, session, stored } = await openQueued();
  const hold = deferred();
  control.holdSave = hold.promise;
  session.updateValue("title", "Typing");
  const moving = session.changeStatus("draft");
  await flushMicrotasks();
  session.updateValue("title", "Live");
  const reset = session.resetField("publishedAt");
  hold.resolve();
  assert.equal(await moving, true);
  await settle(session);
  reset?.undo();
  await settle(session);
  assert.equal(stored.values.publishedAt, "2026-11-06T10:00:00.000Z");
  assert.equal(stored.publishStatus, "draft");
});

test("undoing a reset that could not be saved keeps the item queued without a notice", async () => {
  const { controller, control, session, stored } = await openQueued();
  control.failSave = true;
  const reset = session.resetField("publishedAt");
  assert.equal(await session.flush(), false);
  reset?.undo();
  await flushMicrotasks();
  control.failSave = false;
  await session.retry();
  await settle(session);
  assert.equal(stored.values.publishedAt, "2026-11-06T10:00:00.000Z");
  assert.equal(stored.publishStatus, "queued_to_publish");
  assert.equal(viewOf(controller).statusIssue, null);
});

test("Undo saves the change and its place in the queue together, so leaving at once loses neither", async () => {
  const { control, session, stored } = await openQueued();
  const reset = session.resetField("publishedAt");
  await settle(session);
  assert.equal(stored.publishStatus, "published");
  const saves = control.saves.length;
  reset?.undo();
  // What Back, another item and the Publish button wait for.
  assert.equal(await session.flush(), true);
  assert.equal(stored.publishStatus, "queued_to_publish");
  assert.equal(control.saves.length, saves + 1);
  session.select(null);
  await flushMicrotasks();
  assert.equal(stored.values.publishedAt, "2026-11-06T10:00:00.000Z");
  assert.equal(stored.publishStatus, "queued_to_publish");
});

test("resetting again right after Undo leaves nothing in the queue", async () => {
  const { control, session, stored } = await openQueued();
  session.resetField("publishedAt")?.undo();
  await settle(session);
  assert.equal(stored.publishStatus, "queued_to_publish");
  const reset = session.resetField("publishedAt");
  await settle(session);
  const hold = deferred();
  control.holdSave = hold.promise;
  reset?.undo();
  await flushMicrotasks();
  session.resetField("publishedAt");
  hold.resolve();
  await settle(session);
  assert.equal(stored.values.publishedAt, "2026-11-01T10:00:00.000Z");
  assert.equal(stored.publishStatus, "published");
});

test("a reset made while the edit is being saved for the queue leaves nothing to queue until it is undone", async () => {
  const { control, session, stored } = await openRecord();
  stored.liveValues = { ...stored.liveValues, publishedAt: "2026-11-01T10:00:00.000Z" };
  await session.reload();
  const hold = deferred();
  control.holdSave = hold.promise;
  session.updateValue("publishedAt", "2026-11-06T10:00:00.000Z");
  const queueing = session.changeStatus("queued_to_publish");
  await flushMicrotasks();
  const reset = session.resetField("publishedAt");
  hold.resolve();
  assert.equal(await queueing, true);
  await settle(session);
  assert.equal(stored.values.publishedAt, "2026-11-01T10:00:00.000Z");
  assert.equal(stored.publishStatus, "published");
  reset?.undo();
  await settle(session);
  assert.equal(stored.values.publishedAt, "2026-11-06T10:00:00.000Z");
  assert.equal(stored.publishStatus, "queued_to_publish");
});

test("an Undo that could not be saved keeps its place in the queue for the retry", async () => {
  const { control, session, stored } = await openQueued();
  const reset = session.resetField("publishedAt");
  await settle(session);
  control.failSave = true;
  reset?.undo();
  assert.equal(await session.flush(), false);
  control.failSave = false;
  assert.equal(await session.retry(), true);
  assert.equal(stored.values.publishedAt, "2026-11-06T10:00:00.000Z");
  assert.equal(stored.publishStatus, "queued_to_publish");
});

test("an Undo keeps its text when the queue refuses the item", async () => {
  const { controller, session, stored } = await openQueued();
  session.updateValue("title", "Queued edit");
  const reset = [session.resetField("title"), session.resetField("publishedAt")];
  await settle(session);
  assert.equal(stored.publishStatus, "published");
  // Its required date has gone from the item meanwhile, so it cannot be queued.
  stored.values = { ...stored.values, publishedAt: null };
  stored.liveValues = { ...stored.liveValues, publishedAt: null };
  controller.store.set((state) => ({ ...state, session: { ...state.session, draft: structuredClone(stored), lastSaved: structuredClone(stored) } }));
  reset[0]?.undo();
  await settle(session);
  assert.equal(stored.values.title, "Queued edit");
  assert.equal(stored.publishStatus, "draft");
  assert.equal(viewOf(controller).isDirty, false);
  assert.equal(viewOf(controller).statusIssue?.action, "queued_to_publish");
});

test("opening an item again ends its earlier resets", async () => {
  const { session, stored } = await openQueued();
  session.updateValue("title", "Queued edit");
  session.resetField("title");
  await settle(session);
  session.select(null);
  session.select("r1");
  session.load("articles", "r1");
  await flushMicrotasks();
  session.updateValue("publishedAt", "2026-11-01T10:00:00.000Z");
  await settle(session);
  assert.equal(stored.publishStatus, "queued_to_publish");
});

test("an edit made before a reset saves keeps the item in the queue", async () => {
  const { control, session, stored } = await openQueued();
  const hold = deferred();
  control.holdSave = hold.promise;
  session.updateValue("gallery", "[]");
  void session.flush();
  await flushMicrotasks();
  session.updateValue("gallery", '[{"src":"/a.jpg"}]');
  session.resetField("publishedAt");
  session.updateValue("title", "Typed while saving");
  hold.resolve();
  await settle(session);
  assert.equal(stored.values.title, "Typed while saving");
  assert.equal(stored.publishStatus, "queued_to_publish");
});

test("an article's redirect choice goes back with its slug", async () => {
  const { session, stored } = await openRecord();
  stored.values = { ...stored.values, slug: "old", previousSlugs: "" };
  stored.liveValues = { ...stored.liveValues, slug: "old", previousSlugs: "" };
  await session.reload();
  session.updateValue("slug", "new");
  session.updateValue("previousSlugs", '["old"]');
  const reset = session.resetField("slug");
  assert.equal(reset?.otherChanges, 0);
  await settle(session);
  assert.deepEqual([stored.values.slug, stored.values.previousSlugs, stored.publishStatus], ["old", "", "published"]);
  reset?.undo();
  await settle(session);
  assert.deepEqual([stored.values.slug, stored.values.previousSlugs], ["new", '["old"]']);
});

test("Undo keeps what was written after the reset, even once the item is unpublished", async () => {
  const { session, stored } = await openRecord();
  session.updateValue("title", "Edited");
  const reset = session.resetField("title");
  await settle(session);
  assert.equal(await session.changeStatus("not_published"), true);
  stored.liveValues = null;
  await session.reload();
  session.updateValue("title", "Newer text");
  reset?.undo();
  await settle(session);
  assert.equal(stored.values.title, "Newer text");
});

test("Undo does nothing once the item is closed or another is open", async () => {
  const { controller, extraRecords, session, stored } = await openRecord();
  extraRecords.push({ ...structuredClone(stored), id: "r2" });
  session.updateValue("title", "Edited");
  assert.equal(await session.flush(), true);
  const reset = session.resetField("title");
  assert.equal(await session.flush(), true);
  session.select(null);
  reset?.undo();
  await flushMicrotasks();
  assert.equal(stored.values.title, "Live");
  assert.equal(viewOf(controller).record, null);
  session.select("r2");
  session.load("articles", "r2");
  await flushMicrotasks();
  assert.equal(viewOf(controller).record?.id, "r2");
  reset?.undo();
  await settle(session);
  assert.equal(extraRecords[0].values.title, "Live");
});

test("an item that was never published has nothing to reset to", async () => {
  const { session, stored } = await openRecord();
  stored.liveValues = null;
  stored.publishStatus = "not_published";
  session.select(null);
  session.select("r1");
  session.load("articles", "r1");
  await flushMicrotasks();
  session.updateValue("title", "Edited");
  assert.equal(session.resetField("title"), null);
});

test("a status change on a deleted record says it is gone, not that the content is saved", async () => {
  const { controller, control, session } = await openRecord();
  control.missing = true;
  assert.equal(await session.changeStatus("queued_to_publish"), false);
  const view = controller.views.session(controller.store.get());
  assert.equal(view.saveIssueKind, "missing");
  assert.equal(view.statusIssue, null);
});

test("a deleted record keeps typing and saves as a new record after delayed create and list", async () => {
  const { controller, control, session } = await openRecord();
  control.missing = true;
  session.updateValue("title", "Text typed before recovery");
  assert.equal(await session.flush(), false);
  let view = controller.views.session(controller.store.get());
  assert.equal(view.saveIssueKind, "missing");
  assert.equal(saveStateOf(view).kind, "missing", "paused autosave must not disguise deletion as a conflict");

  const create = deferred();
  const list = deferred();
  control.holdCreate = create.promise;
  control.holdList = list.promise;
  const savingAsNew = session.saveAsNew();
  await flushMicrotasks();
  session.updateValue("title", "Typed while creating");
  create.resolve();
  await flushMicrotasks();
  session.updateValue("title", "Typed while listing");
  list.resolve();
  assert.equal(await savingAsNew, true);
  view = controller.views.session(controller.store.get());
  assert.equal(view.selectedId, "copy-1");
  assert.equal(view.record?.values.title, "Typed while listing");
  assert.equal(view.record?.publishStatus, "not_published");
  assert.equal(await session.flush(), true);
  assert.equal((await control.saves.at(-1))?.values.title, "Typed while listing");
});

test("a status change waits for the in-flight autosave and ships the latest values with it", async () => {
  const { controller, control, session } = await openRecord();
  session.updateValue("publishedAt", "2026-11-06T10:00:00.000Z");
  assert.equal(await session.flush(), true);
  const before = control.saves.length;
  const hold = deferred();
  control.holdSave = hold.promise;
  session.updateValue("title", "Queued title");
  const saving = session.flush();
  await flushMicrotasks();
  const queueing = session.changeStatus("queued_to_publish");
  session.updateValue("title", "Queued title, final");
  await flushMicrotasks();
  assert.equal(control.saves.length, before + 1, "the status change has not started while a save is in flight");
  control.holdSave = null;
  hold.resolve();
  assert.equal(await saving, true);
  assert.equal(await queueing, true);
  assert.equal(control.maxInFlight, 1, "never two PUTs at once");
  const last = control.saves.at(-1)!;
  assert.equal(last.publishStatus, "queued_to_publish");
  assert.equal(last.values.title, "Queued title, final");
  assert.equal(controller.views.session(controller.store.get()).record?.publishStatus, "queued_to_publish");
});

test("a failed flush reports false and keeps the edit, so navigation can guard", async () => {
  const { controller, control, session } = await openRecord();
  control.failSave = true;
  session.updateValue("title", "Unsaved");
  assert.equal(await session.flush(), false);
  const view = controller.views.session(controller.store.get());
  assert.equal(view.isDirty, true);
  assert.equal(view.record?.values.title, "Unsaved");
  assert.equal(view.autosave.phase, "failed");
  session.select(null); // dispose the queue's backoff timer
});

test("a conflict pauses autosave; reload resumes it from the server copy", async () => {
  const { controller, session, stored } = await openRecord();
  // Someone else saves first.
  stored.modifiedAt = "v-elsewhere";
  stored.values = { ...stored.values, title: "Changed elsewhere" };
  session.updateValue("title", "Mine");
  assert.equal(await session.flush(), false);
  let view = controller.views.session(controller.store.get());
  assert.equal(view.hasConflict, true);
  assert.equal(view.autosave.phase, "paused");
  await session.reload();
  view = controller.views.session(controller.store.get());
  assert.equal(view.hasConflict, false);
  assert.equal(view.record?.values.title, "Changed elsewhere");
  session.updateValue("title", "After reload");
  assert.equal(await session.flush(), true);
  assert.equal(stored.values.title, "After reload");
});

test("a refused queue keeps Saved, saves pending edits first, names the field and is never retried", async () => {
  const { controller, control, session, stored } = await openRecord();
  session.updateValue("title", "Typed just before queueing");
  assert.equal(await session.changeStatus("queued_to_publish"), false);

  assert.equal(control.saves.length, 2, "a plain save, then the status change");
  assert.equal(control.saves[0].publishStatus, "published", "pending edits are saved without the status first");
  assert.equal(control.saves[1].publishStatus, "queued_to_publish");
  assert.equal(stored.values.title, "Typed just before queueing", "the content was saved");

  let view = controller.views.session(controller.store.get());
  assert.equal(view.saveIssue, null, "not a save problem");
  assert.equal(saveStateOf(view).label, "Saved", "the save state still says Saved");
  assert.deepEqual(view.statusIssue, { action: "queued_to_publish", message: "Published at is required.", fields: [{ field: "publishedAt", message: "Published at is required." }] });
  assert.equal(view.autosave.phase, "idle");
  assert.equal(view.autosave.retryInMs, null);
  await new Promise((resolve) => setTimeout(resolve, 2500));
  assert.equal(control.saves.length, 2, "nothing retries the status change on its own");

  // Editing the named field drops it from the issue; with none left the banner clears (no stale error).
  session.updateValue("publishedAt", "2026-11-06T10:00:00.000Z");
  view = controller.views.session(controller.store.get());
  assert.equal(view.statusIssue, null);
  assert.equal(await session.changeStatus("queued_to_publish"), true);
  view = controller.views.session(controller.store.get());
  assert.equal(view.statusIssue, null, "a successful status action clears it");
  assert.equal(view.record?.publishStatus, "queued_to_publish");
  session.select(null);
});

test("a status issue clears when the record changes and can be dismissed", async () => {
  const { controller, session } = await openRecord();
  await session.changeStatus("queued_to_publish");
  assert.ok(controller.views.session(controller.store.get()).statusIssue);
  session.dismissStatusIssue();
  assert.equal(controller.views.session(controller.store.get()).statusIssue, null);
  await session.changeStatus("queued_to_publish");
  session.select("r1");
  assert.equal(controller.store.get().session.statusIssue, null);
});

test("if saving the pending edits fails, the status change is not attempted and it is a save problem", async () => {
  const { controller, control, session } = await openRecord();
  control.failSave = true;
  session.updateValue("title", "Offline edit");
  assert.equal(await session.changeStatus("queued_to_publish"), false);
  assert.equal(control.saves.every((record) => record.publishStatus !== "queued_to_publish"), true, "no status PUT after a failed save");
  const view = controller.views.session(controller.store.get());
  assert.equal(view.statusIssue, null);
  assert.ok(view.saveIssue);
  assert.equal(saveStateOf(view).label, "Couldn't save");
  session.select(null);
});

test("the field is found from the message when a transport drops validation details", async () => {
  const { controller, session } = await openRecord({ validationDetails: false });
  await session.changeStatus("queued_to_publish");
  assert.equal(controller.views.session(controller.store.get()).statusIssue?.fields[0]?.field, "publishedAt");
  // Longest label wins ("Published at" over "Published").
  assert.equal(fieldOfError(collection, new CmsError("validation", "Published at is required.")), "publishedAt");
  assert.equal(fieldOfError(collection, new CmsError("conflict", "Published at is required.")), null);
});

test("an upload inside a list or group is busy, waited for, and reported if its item is left", async () => {
  const { controller, session } = await openRecord();
  const hold = deferred();
  const upload = session.trackUpload("gallery", '"a.png"', async () => {
    await hold.promise;
    return false;
  });
  assert.equal(controller.views.session(controller.store.get()).uploadingField, "gallery");
  let settled = false;
  const settling = session.settleUploads().then(() => { settled = true; });
  await flushMicrotasks();
  assert.equal(settled, false, "leaving the item waits for the upload");
  session.select(null);
  hold.resolve();
  await Promise.all([upload, settling]);
  assert.match(controller.store.get().error ?? "", /a\.png.*was not added/);
});
