import assert from "node:assert/strict";
import { test } from "node:test";
import type { CmsBackend, CmsCollectionSummary, CmsRecord } from "../src/cms/types";
import { invalidateReferenceLabels, loadReferenceLabels, referenceLabelFor, subscribeReferenceLabels } from "../src/hooks/use-reference-labels";

// Final review N3: the shared reference-label cache.

const authors = {
  id: "authors",
  label: "Authors",
  titleField: "name",
  fields: [
    { key: "name", label: "Name", type: "text" },
    { key: "slug", label: "Slug", type: "slug" },
    { key: "bio", label: "Bio", type: "textarea" }
  ],
  listColumns: [],
  count: 1,
  queuedCount: 0
} as unknown as CmsCollectionSummary;

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function backendWith(rows: CmsRecord[]) {
  const reads: Array<() => void> = [];
  let manual = false;
  let listCalls = 0;
  const backend = {
    data: {
      listCollections: async () => [authors],
      listRecords: async () => {
        listCalls++;
        const snapshot = structuredClone(rows);
        if (manual) await new Promise<void>((resolve) => reads.push(resolve));
        return { records: snapshot, total: snapshot.length };
      }
    }
  } as unknown as CmsBackend;
  return {
    backend,
    holdReads: () => { manual = true; },
    releaseRead: () => reads.shift()?.(),
    pendingReads: () => reads.length,
    listCalls: () => listCalls
  };
}

test("an invalidation while a load is in flight reloads once it settles (N3)", async () => {
  const rows: CmsRecord[] = [{ id: "a1", publishStatus: "draft", createdAt: "c", modifiedAt: "m", values: { name: "Maya", slug: "maya" }, liveValues: null }];
  const harness = backendWith(rows);
  const stop = subscribeReferenceLabels(() => {});
  try {
    harness.holdReads();
    loadReferenceLabels(harness.backend, "authors", "slug");
    await settle();
    assert.equal(harness.pendingReads(), 1, "the first read is in flight (it saw “Maya”)");
    rows[0].values.name = "Maya Rosenberg"; // a save lands meanwhile
    invalidateReferenceLabels("authors");
    harness.releaseRead();
    await settle();
    await settle();
    assert.equal(harness.pendingReads(), 1, "a second read was started for the invalidation");
    harness.releaseRead();
    await settle();
    await settle();
    assert.equal(referenceLabelFor(harness.backend, "authors", "slug", "maya"), "Maya Rosenberg", "the newer name wins");
  } finally {
    stop();
  }
});

test("only a change to the label or value field invalidates the labels (N3)", async () => {
  const rows: CmsRecord[] = [{ id: "a1", publishStatus: "draft", createdAt: "c", modifiedAt: "m", values: { name: "Ada", slug: "ada", bio: "x" }, liveValues: null }];
  const harness = backendWith(rows);
  const stop = subscribeReferenceLabels(() => {});
  try {
    loadReferenceLabels(harness.backend, "authors", "slug");
    await settle();
    await settle();
    const calls = harness.listCalls();
    invalidateReferenceLabels("authors", { before: { name: "Ada", slug: "ada", bio: "x" }, after: { name: "Ada", slug: "ada", bio: "y" } });
    await settle();
    assert.equal(harness.listCalls(), calls, "a bio edit (every autosave of an author) refetches nothing");
    invalidateReferenceLabels("authors", { before: { name: "Ada", slug: "ada" }, after: { name: "Ada L.", slug: "ada" } });
    await settle();
    await settle();
    assert.equal(harness.listCalls(), calls + 1, "a name change reloads the labels");
    assert.equal(referenceLabelFor(harness.backend, "authors", "slug", "ada"), "Ada", "the reload read the stored rows");
  } finally {
    stop();
  }
});

test("a collection the workspace already holds is not fetched again (SUQ-8)", async () => {
  let fetched = 0;
  const harness = backendWith([{ id: "a1", publishStatus: "draft", createdAt: "c", modifiedAt: "m", values: { name: "Maya", slug: "maya" }, liveValues: null }]);
  const listCollections = harness.backend.data.listCollections;
  harness.backend.data.listCollections = async () => { fetched++; return listCollections(); };
  loadReferenceLabels(harness.backend, "authors", "slug", [authors]);
  await settle();
  assert.equal(referenceLabelFor(harness.backend, "authors", "slug", "maya"), "Maya");
  assert.equal(fetched, 0);
});
