import assert from "node:assert/strict";
import { test } from "node:test";
import { usageFacts } from "../src/lib/usage.ts";

test("usage is three plain numbers without limits", () => {
  assert.deepEqual(usageFacts({ records: 2400, bytes: 1_100_000, submissions: 0 }), [
    { label: "Items", value: "2,400" }, { label: "Content size", value: "1.1 MB" }, { label: "Form submissions", value: "0" }
  ]);
});

test("a number that didn’t arrive never hides the others", () => {
  const values = (usage: Parameters<typeof usageFacts>[0]) => usageFacts(usage).map(({ value }) => value);
  assert.deepEqual(values({ records: 3, submissions: null }), ["3", undefined, undefined]);
  assert.deepEqual(values(undefined), [undefined, undefined, undefined]);
});
