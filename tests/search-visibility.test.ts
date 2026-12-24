import assert from "node:assert/strict";
import { test } from "node:test";
import { collectionRegistry } from "../src/cms/registry.ts";
import { searchWarning } from "../src/lib/search-warning.ts";

test("the warning says whether the live site is hidden now or after publishing", () => {
  const warn = (live: boolean | null, next: boolean) => searchWarning({ values: { allowIndexing: next }, liveValues: live === null ? null : { allowIndexing: live } });
  assert.equal(warn(true, true), null);
  assert.equal(warn(null, true), null);
  assert.equal(warn(true, false), "After you publish, people won’t find your live site on Google.");
  assert.equal(warn(null, false), "After you publish, people won’t find your live site on Google.");
  assert.equal(warn(false, false), "People can’t find your live site on Google. Turn this on and publish to show it.");
  assert.equal(warn(false, true), "Still hidden. Publish to show your live site on Google.");
});

test("a page can be hidden from search engines", () => {
  const pages = collectionRegistry.find(({ id }) => id === "page-settings");
  assert.equal(pages?.fields.find(({ key }) => key === "noindex")?.type, "boolean");
});
