import assert from "node:assert/strict";
import test from "node:test";
import { collectionRegistry, type CmsDataAdapter, type CmsRecord, type CmsStorageAdapter } from "@three-acts/authoring/cms";
import { parseCsv, readCsvRecords, tableFromRecords, toCsv } from "../src/lib/csv";
import { reviewDeletion } from "../src/lib/delete-relations";
import { recordsToCsv } from "../src/lib/export-records";
import { autoMapColumns, previewImport } from "../src/lib/import-preview";
import { transferTargets } from "../src/lib/reference-transfer";
import { lastRestore, rememberRestore, restoreDigest, restoreScope } from "../src/lib/restore-operation";
import { readSubmissionBackup, submissionBackup } from "../src/lib/submission-backup";
import { createWorkspaceController } from "../src/workspace/controller";

const forms = collectionRegistry.find(({ id }) => id === "form-submissions")!;
const cases = collectionRegistry.find(({ id }) => id === "case-studies")!;
const record = (id: string, values: CmsRecord["values"]): CmsRecord => ({
  id, values, liveValues: null, publishStatus: "not_published", createdAt: "c", modifiedAt: "m"
});

test("two backup round trips retain literal visitor text, unknown consent and form identity", () => {
  const input = ["+27 10 234", "010 000", "'+27", "'=hello", "=formula", "@literal", "-123", "\t01"].map((phone, index) =>
    record(String(index), { submittedBy: "Visitor", email: "visitor@example.test", phone, form: index ? "contact" : "newsletter",
      message: "'literal\r\n+test", consent: index === 0 ? null : index === 1, score: 5, attachment: "old.jpg", briefName: "private.pdf" }));
  const csv = recordsToCsv(forms, input);
  assert.equal(parseCsv(csv).rows[0].phone, "'+27 10 234");
  assert.equal(readSubmissionBackup(readCsvRecords(csv), forms), null);
  assert.ok(!csv.includes("private.pdf"));
  let records = input;
  for (let round = 0; round < 2; round++) {
    const text = submissionBackup(forms, records);
    assert.ok(!text.includes("private.pdf"));
    const raw = readCsvRecords(text);
    assert.throws(() => readSubmissionBackup(readCsvRecords(text.replace("v1", "v9")), forms), /supported/);
    assert.throws(() => readSubmissionBackup(readCsvRecords(text.replace("v:", "x:")), forms), /damaged/);
    const table = tableFromRecords(readSubmissionBackup(raw, forms)!);
    const result = previewImport(table, forms, autoMapColumns(table.headers, forms));
    assert.deepEqual(result.issues, []);
    records = result.rows.map((values, index) => record(String(index), values));
    records.forEach(({ values }, index) => {
      for (const key of ["message", "phone", "consent", "form", "score", "attachment"]) assert.equal(values[key], input[index].values[key]);
      assert.equal(values.replyConsent, "unconfirmed");
      assert.equal(values.marketingConsent, "unconfirmed");
    });
  }
});

test("receipt scope isolates sites and forms, and skips and reviewed files affect the digest", async () => {
  const key = restoreScope("rest", "workspace", "site", "contact");
  const digest = await restoreDigest({ file: "one", skipped: [2] });
  assert.notEqual(digest, await restoreDigest({ file: "one", skipped: [3] }));
  assert.notEqual(digest, await restoreDigest({ file: "two", skipped: [2] }));
  rememberRestore(key, { id: "id", startedAt: new Date().toISOString(), count: 2, complete: false, digest });
  assert.equal(lastRestore(key)?.digest, digest);
  assert.equal(lastRestore(restoreScope("rest", "workspace", "second", "contact")), undefined);
  assert.equal(lastRestore(restoreScope("rest", "workspace", "site", "newsletter")), undefined);
});

test("transfer maps every distinct source key explicitly, preserves order and handles duplicate names", () => {
  const table = parseCsv(toCsv(["title", "client", "services"], [
    ["One", "collision", '["one","two"]'], ["Two", "collision", '["two","one"]']
  ]));
  const mapping = autoMapColumns(table.headers, cases);
  const indexes = new Map([
    ["client", new Map([["collision", "Unknown"], ["other", "Unknown"]])],
    ["services", new Map([["a", "Film"], ["b", "Strategy"]])]
  ]);
  const targets = transferTargets(cases.fields, table, mapping, indexes);
  assert.equal(targets.length, 3);
  const transfer = new Map<string, string>();
  const dryRun = () => previewImport(table, cases, mapping, [], indexes, { transfer });
  assert.equal(dryRun().issues.length, 4);
  for (const [index, value] of ["other", "b", "a"].entries()) transfer.set(targets[index].key, value);
  assert.deepEqual(dryRun().issues, []);
  assert.deepEqual(dryRun().rows.map(({ client, services }) => [client, services]), [["other", '["b","a"]'], ["other", '["a","b"]']]);
  transfer.set(targets[1].key, "a");
  assert.match(dryRun().issues[0].message, /duplicate/);
  indexes.get("client")!.delete("other");
  assert.match(dryRun().issues[0].message, /Choose a destination/);
});

test("working dependencies delete in order, external, cyclic and live uses block", async () => {
  const clients = { ...cases, id: "clients", fields: cases.fields.filter(({ key }) => key === "client") };
  const a = record("a", { client: "b" });
  const b = record("b", {});
  const data = { listRecords: async () => ({ records: [a, b], total: 2 }) };
  const review = (...ids: string[]) => reviewDeletion(data, [clients], "clients", ids);
  assert.deepEqual((await review("b", "a")).groups, [["a"], ["b"]]);
  assert.equal((await review("b")).blockers[0].field, "client");
  b.values.client = "a";
  assert.equal((await review("a", "b")).cycle, true);
  b.values = {};
  a.liveValues = { ...a.values };
  assert.equal((await review("a", "b")).blockers[0].live, true);
});

test("late API rejection leaves only the unresolved row checked and its editor open", async () => {
  let rows = [record("a", { title: "One" }), record("b", { title: "Two" })];
  const data = {
    listCollections: async () => [{ ...cases, count: 2, queuedCount: 0 }],
    listRecords: async () => ({ records: rows, total: rows.length }),
    deleteRecord: async (_collection: string, id: string) => {
      if (id === "a") throw new Error("New reference");
      rows = rows.filter((row) => row.id !== id);
    }
  } as CmsDataAdapter;
  const controller = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  const { list, session } = controller.actions;
  controller.actions.collections.load();
  await new Promise((resolve) => setImmediate(resolve));
  controller.actions.collections.select(cases.id);
  list.load(cases.id);
  await new Promise((resolve) => setImmediate(resolve));
  session.select("a");
  list.toggleSelectionMode();
  list.toggleSelected("a");
  list.toggleSelected("b");
  await list.deleteRecords(["b", "a"]);
  const state = controller.store.get();
  assert.deepEqual([...state.list.selectedIds], ["a"]);
  assert.ok(state.list.selectionMode);
  assert.equal(state.session.selectedId, "a");
});

test("a refused draft deletion leaves its target unattempted and both records selected", async () => {
  const faqs = collectionRegistry.find(({ id }) => id === "faqs")!;
  const rows = [
    record("original", { question: "Original question" }),
    record("draft", { question: "Translated question", translationOf: "original" })
  ];
  const calls: string[] = [];
  const data = {
    listCollections: async () => [{ ...faqs, count: rows.length, queuedCount: 0 }],
    listRecords: async () => ({ records: rows, total: rows.length }),
    deleteRecord: async (_collection: string, id: string) => {
      calls.push(id);
      if (id === "draft") throw new Error("Server unavailable.");
    }
  } as CmsDataAdapter;
  const controller = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  const { collections, list, session } = controller.actions;
  collections.load();
  await new Promise((resolve) => setImmediate(resolve));
  collections.select(faqs.id);
  list.load(faqs.id);
  await new Promise((resolve) => setImmediate(resolve));
  session.select("original");
  list.toggleSelectionMode();
  list.toggleSelectAll(true);
  const ids = [...controller.store.get().list.selectedIds];
  const { groups } = await reviewDeletion(data, [faqs], faqs.id, ids);
  assert.deepEqual(groups, [["draft"], ["original"]]);
  await list.deleteRecords(ids, groups);
  const state = controller.store.get();
  assert.deepEqual(calls, ["draft"]);
  assert.deepEqual(state.list.selectedIds, new Set(["draft", "original"]));
  assert.ok(state.list.selectionMode);
  assert.equal(state.session.selectedId, "original");
  assert.equal(state.notice, null);
  assert.equal(state.error, "Unable to delete “Translated question”. Server unavailable. 1 related deletion was not attempted because an earlier deletion failed.");
});

test("the response and initial reload both fail, then a check refreshes rows and counts without resending", async () => {
  const committed = record("restored", { submittedBy: "Visitor", form: "contact" });
  let reads = 0;
  let writes = 0;
  const data = {
    listCollections: async () => [{ ...forms, count: 0, queuedCount: 0, submissionAccess: "manage" }],
    listRecords: async () => {
      if (++reads < 3) throw new Error("Still offline");
      return { records: [committed], total: 1 };
    },
    importRecords: async (_id, rows, options) => {
      if (options?.restore?.checkOnly) {
        assert.deepEqual(rows, []);
        return [committed];
      }
      writes++;
      throw new Error("Reply lost after commit");
    }
  } as CmsDataAdapter;
  const controller = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  const { list } = controller.actions;
  controller.actions.collections.load();
  await new Promise((resolve) => setImmediate(resolve));
  controller.actions.collections.select(forms.id);
  list.setImportOpen(true);
  const id = crypto.randomUUID();
  await assert.rejects(list.importRecords([committed.values], { restore: { id, count: 1 } }));
  const failedRead = await list.checkRestore(id, 1);
  assert.equal(failedRead.found, 1);
  assert.ok(failedRead.refreshError);
  assert.ok(controller.store.get().list.isImportOpen);
  assert.deepEqual(await list.checkRestore(id, 1), { found: 1 });
  const state = controller.store.get();
  assert.deepEqual(state.list.records, [committed]);
  assert.equal(state.collections.items.find((item) => item.id === forms.id)?.count, 1);
  assert.equal(writes, 1);
});

test("mock restores a marked phone twice with unknown consent and refuses deleting a referenced client", async (t) => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { setTimeout: (fn: () => void) => queueMicrotask(fn), sessionStorage: { getItem: () => null } }
  });
  t.after(() => { Reflect.deleteProperty(globalThis, "window"); });
  const { mockCmsBackend: { data } } = await import("../src/cms/mock-adapter");
  let source = record("initial", { submittedBy: "Visitor", email: "user@example.test", form: "contact", phone: "+2711", message: "'+27\r\n'Hello", consent: null });
  for (let i = 0; i < 2; i++) {
    const backup = readSubmissionBackup(readCsvRecords(submissionBackup(forms, [source])), forms)!;
    const table = tableFromRecords(backup);
    const { rows } = previewImport(table, forms, autoMapColumns(table.headers, forms));
    const restore = { id: crypto.randomUUID(), count: 1 };
    const [saved] = await data.importRecords(forms.id, rows, { restore });
    assert.equal(saved.values.consent, null);
    assert.equal(saved.values.phone, "+2711");
    assert.equal(saved.values.message, "'+27\r\n'Hello");
    assert.deepEqual(await data.importRecords(forms.id, [], { restore: { ...restore, checkOnly: true } }), [saved]);
    assert.deepEqual(await data.importRecords(forms.id, rows, { restore }), [saved]);
    source = saved;
  }
  const [example] = (await data.listRecords(cases.id)).records;
  await assert.rejects(data.deleteRecord("clients", String(example.values.client)), /Client/);
  const client = await data.createRecord("clients", { name: "New client" });
  const [created, deleted] = await Promise.allSettled([
    data.createRecord(cases.id, { title: "Work", slug: "work", client: client.id }),
    data.deleteRecord("clients", client.id)
  ]);
  assert.equal(created.status, "fulfilled");
  assert.equal(deleted.status, "rejected");
});
