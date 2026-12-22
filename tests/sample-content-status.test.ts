import assert from "node:assert/strict";
import { test } from "node:test";
import { hasPublishWorkflow } from "@three-acts/authoring/cms";
import { mockCmsBackend } from "../src/cms/mock-adapter";

// The mock adapter waits through window.setTimeout; nothing here needs its delay.
Object.defineProperty(globalThis, "window", { configurable: true, value: { setTimeout: (done: () => void) => globalThis.setTimeout(done, 0) } });

test("a published sample item is published again once its only edit is taken back", async () => {
  const { data } = mockCmsBackend;
  let checked = 0;
  for (const collection of await data.listCollections()) {
    if (!hasPublishWorkflow(collection)) continue;
    const { key } = collection.fields.find((field) => field.type === "text" && !("format" in field && field.format) && !("readOnly" in field && field.readOnly)) ?? {};
    const { records } = await data.listRecords(collection.id);
    for (const { id, publishStatus } of key ? records : []) {
      if (publishStatus !== "published") continue;
      const before = await data.getRecord(collection.id, id);
      const edited = await data.saveRecord(collection.id, { ...before, values: { ...before.values, [key!]: `${before.values[key!]} edited` } });
      const after = await data.saveRecord(collection.id, { ...edited, values: { ...edited.values, [key!]: before.values[key!] } });
      assert.deepEqual([edited.publishStatus, after.publishStatus], ["draft", "published"], `${collection.id}/${id}`);
      checked += 1;
    }
  }
  assert.ok(checked > 20, `${checked} items`);
});
