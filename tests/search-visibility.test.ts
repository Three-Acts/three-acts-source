import assert from "node:assert/strict";
import { test } from "node:test";
import { collectionRegistry } from "../src/cms/registry.ts";
import { searchWarning } from "../src/lib/search-warning.ts";

test("the warning says whether the live site is hidden now or after publishing", () => {
  const warn = (live: boolean | null, next: boolean) => searchWarning({ values: { allowIndexing: next }, liveValues: live === null ? null : { allowIndexing: live } });
  assert.equal(warn(true, true), null);
  assert.equal(warn(null, true), null);
  assert.match(warn(true, false)!, /^Once you publish/);
  assert.match(warn(null, false)!, /^Once you publish/);
  assert.match(warn(false, false)!, /^Your live site is hidden/);
  assert.match(warn(false, true)!, /still hidden/);
});

test("a page can be hidden from search engines", () => {
  const pages = collectionRegistry.find(({ id }) => id === "page-settings");
  assert.equal(pages?.fields.find(({ key }) => key === "noindex")?.type, "boolean");
});
