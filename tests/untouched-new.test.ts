import assert from "node:assert/strict";
import { test } from "node:test";
import type { CmsCollectionSummary, CmsDataAdapter, CmsRecord, CmsStorageAdapter } from "../src/cms/types";
import { createWorkspaceController } from "../src/workspace/controller";

// F11 residue: New → reload (or closing the tab) left an "Untitled" record.
// The untouched New record is remembered in this browser and removed on the
// next start, unless it was edited (or went live) since.

const tick = async () => {
  for (let index = 0; index < 40; index++) await Promise.resolve();
};

const faqs = { id: "faqs", label: "FAQs", mode: "editorial", titleField: "question", fields: [{ key: "question", label: "Question", type: "text" }], listColumns: [], count: 0, queuedCount: 0 } as unknown as CmsCollectionSummary;

function memoryStorage() {
  const items = new Map<string, string>();
  return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key), items };
}

function fakeLocks() {
  const held = new Map<string, { mode: "shared" | "exclusive"; release: () => void }[]>();
  return {
    request: async (name: string, options: { mode?: "shared" | "exclusive"; ifAvailable?: boolean }, callback: (lock: object | null) => Promise<void> | void) => {
      const mode = options.mode ?? "exclusive";
      const claims = held.get(name) ?? [];
      if (claims.length && (mode === "exclusive" || claims.some((claim) => claim.mode === "exclusive"))) return options.ifAvailable ? callback(null) : undefined;
      let resolve!: () => void;
      const waiting = new Promise<void>((done) => { resolve = done; });
      const claim = { mode, release: resolve };
      held.set(name, [...claims, claim]);
      try { await callback({}); }
      finally {
        resolve();
        const left = (held.get(name) ?? []).filter((current) => current !== claim);
        if (left.length) held.set(name, left); else held.delete(name);
      }
      await waiting;
    },
    releaseAll() {
      for (const claims of held.values()) for (const claim of claims) claim.release();
      held.clear();
    }
  };
}

function setTabStorage(storage: ReturnType<typeof memoryStorage>) {
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: storage });
}

function backend() {
  const rows: CmsRecord[] = [];
  const deleted: string[] = [];
  const data = {
    listCollections: async () => [faqs],
    listRecords: async () => ({ records: structuredClone(rows), total: rows.length }),
    getRecord: async (_c: string, id: string) => {
      const row = rows.find((item) => item.id === id);
      if (!row) throw Object.assign(new Error("Not found"), { name: "CmsError", code: "not_found" });
      return structuredClone(row);
    },
    createRecord: async () => {
      const record = { id: `new${rows.length + 1}`, publishStatus: "not_published", createdAt: "c", modifiedAt: "m1", values: {}, liveValues: null } as CmsRecord;
      rows.push(structuredClone(record));
      return record;
    },
    deleteRecord: async (_c: string, id: string) => {
      deleted.push(id);
      rows.splice(rows.findIndex((row) => row.id === id), 1);
    }
  } as unknown as CmsDataAdapter;
  return { data, rows, deleted };
}

async function startWithAbandonedNew(workspaceSlug?: string) {
  const locks = fakeLocks();
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { locks } });
  const storage = memoryStorage();
  setTabStorage(storage);
  const { data, rows, deleted } = backend();
  const first = createWorkspaceController({ data, storage: {} as CmsStorageAdapter }, workspaceSlug);
  first.actions.collections.load();
  await tick();
  await first.actions.session.create(); // then the tab reloads: no Back, no switch, no shutdown
  assert.equal(rows.length, 1);
  assert.equal(storage.items.size, 1, "the untouched record is remembered in this tab");
  return { data, rows, deleted, storage, locks };
}

test("a New record left untouched by a reload is removed on the next start (F11)", async (t) => {
  t.after(() => { Reflect.deleteProperty(globalThis, "sessionStorage"); Reflect.deleteProperty(globalThis, "navigator"); });
  const { data, rows, deleted, storage, locks } = await startWithAbandonedNew();
  locks.releaseAll(); // browser releases the page's Web Lock during reload
  const next = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  const stop = next.connect();
  await tick();
  stop();
  assert.deepEqual(deleted, ["new1"]);
  assert.equal(rows.length, 0);
  assert.equal(storage.items.size, 0, "and forgotten");
});

test("a New record edited since (here or elsewhere) is kept (F11)", async (t) => {
  t.after(() => { Reflect.deleteProperty(globalThis, "sessionStorage"); Reflect.deleteProperty(globalThis, "navigator"); });
  const { data, rows, deleted, storage, locks } = await startWithAbandonedNew();
  rows[0].modifiedAt = "m2"; // someone typed a question and it saved
  locks.releaseAll();
  const next = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  const stop = next.connect();
  await tick();
  stop();
  assert.deepEqual(deleted, []);
  assert.equal(rows.length, 1);
  assert.equal(storage.items.size, 0, "forgotten either way");
});

test("editing the New record forgets it at once (F11)", async (t) => {
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { locks: fakeLocks() } });
  t.after(() => { Reflect.deleteProperty(globalThis, "sessionStorage"); Reflect.deleteProperty(globalThis, "navigator"); });
  const storage = memoryStorage();
  setTabStorage(storage);
  const { data } = backend();
  const controller = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  controller.actions.collections.load();
  await tick();
  await controller.actions.session.create();
  assert.equal(storage.items.size, 1);
  controller.actions.session.updateValue("question", "Do you ship abroad?");
  assert.equal(storage.items.size, 0);
  controller.actions.session.discard();
});

test("a duplicated tab cannot clean up a New record while the source tab still owns it", async (t) => {
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { locks: fakeLocks() } });
  t.after(() => { Reflect.deleteProperty(globalThis, "sessionStorage"); Reflect.deleteProperty(globalThis, "navigator"); });
  const firstTab = memoryStorage();
  setTabStorage(firstTab);
  const { data, rows, deleted } = backend();
  const first = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  first.actions.collections.load();
  await tick();
  await first.actions.session.create();
  assert.equal(rows.length, 1);

  const duplicateTab = memoryStorage();
  for (const [key, value] of firstTab.items) duplicateTab.items.set(key, value);
  setTabStorage(duplicateTab);
  const second = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  const stop = second.connect();
  await tick();
  stop();
  assert.deepEqual(deleted, []);
  assert.equal(rows.length, 1, "the New record remains available to its original editor");
});

test("an editor that opened the New row in another tab keeps it when the creator closes", async (t) => {
  const locks = fakeLocks();
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { locks } });
  t.after(() => { Reflect.deleteProperty(globalThis, "sessionStorage"); Reflect.deleteProperty(globalThis, "navigator"); });
  const firstTab = memoryStorage();
  setTabStorage(firstTab);
  const { data, rows, deleted } = backend();
  const first = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  first.actions.collections.load();
  await tick();
  await first.actions.session.create();

  setTabStorage(memoryStorage());
  const second = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  second.actions.collections.load();
  await tick();
  second.actions.session.select("new1");
  second.actions.session.load("faqs", "new1");
  await tick();

  await first.actions.session.shutdown();
  await tick();
  assert.deepEqual(deleted, [], "cleanup must defer while another tab holds the editor claim");
  assert.equal(rows.length, 1);
  await second.actions.session.shutdown();
});


test("an abandoned draft marker only applies to its original workspace", async (t) => {
  t.after(() => { Reflect.deleteProperty(globalThis, "sessionStorage"); Reflect.deleteProperty(globalThis, "navigator"); });
  const alpha = await startWithAbandonedNew("alpha");
  alpha.locks.releaseAll();

  const beta = backend();
  await beta.data.createRecord("faqs", {});
  const betaController = createWorkspaceController({ data: beta.data, storage: {} as CmsStorageAdapter }, "beta");
  await betaController.actions.session.discardAbandonedNew();
  assert.equal(beta.rows[0]?.id, "new1");
  assert.deepEqual(beta.deleted, []);

  const alphaController = createWorkspaceController({ data: alpha.data, storage: {} as CmsStorageAdapter }, "alpha");
  await alphaController.actions.session.discardAbandonedNew();
  assert.deepEqual(alpha.deleted, ["new1"]);
  assert.equal(alpha.storage.items.size, 0);
});
