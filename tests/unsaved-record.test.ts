import assert from "node:assert/strict";
import { test } from "node:test";
import { collectionRegistry } from "../src/cms/registry.ts";
import type { CmsCollection } from "../src/cms/types.ts";
import { isUnsaved, unsavedRecord, valuesToCreate } from "../src/lib/unsaved-record.ts";

const settings = collectionRegistry.find(({ id }) => id === "site-settings") as CmsCollection;

test("a site without settings opens on the defaults, named after the site", () => {
  const record = unsavedRecord(settings, { siteName: "Shop" });
  assert.equal(isUnsaved(record), true);
  assert.deepEqual([record.values.siteName, record.values.allowIndexing, record.values.allowStagingIndexing, record.values.blockAiSearch], ["Shop", true, false, false]);
});

test("the first save sends the site's name and only what was changed", () => {
  const record = unsavedRecord(settings, { siteName: "Shop" });
  assert.deepEqual(valuesToCreate(settings, record), { siteName: "Shop" });
  const changed = { ...record, values: { ...record.values, allowIndexing: false, twitterHandle: "@shop", notAField: "x" } };
  assert.deepEqual(valuesToCreate(settings, changed), { siteName: "Shop", allowIndexing: false, twitterHandle: "@shop" });
});
