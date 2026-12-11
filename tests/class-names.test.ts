import assert from "node:assert/strict";
import test from "node:test";
import { cn } from "../src/lib/class-names";

test("CMS heading size survives merging with its text color", () => {
  assert.equal(cn("truncate text-title font-semibold", "text-cms-text"), "truncate text-title font-semibold text-cms-text");
  assert.equal(cn("text-title text-cms-text", "text-ui text-cms-muted"), "text-ui text-cms-muted");
});
