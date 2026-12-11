import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeRecordResponse } from "../src/lib/merge-record-response";
import type { CmsRecord } from "../src/cms/types";

test("late save/refresh retains new edits and adopts authoritative lifecycle metadata", () => {
  const start: CmsRecord = { id: "article", createdAt: "2026-01-01", modifiedAt: "old", publishStatus: "queued_to_publish", liveValues: null, values: { title: "Sent title", body: "Old body" } };
  const current = { ...start, values: { ...start.values, title: "Typed during request" } };
  const saved: CmsRecord = { ...start, publishStatus: "published", modifiedAt: "new", liveValues: start.values, values: { ...start.values, body: "Normalized body" } };
  const result = mergeRecordResponse(start, current, saved);
  assert.equal(result.values.title, "Typed during request");
  assert.equal(result.values.body, "Normalized body");
  assert.equal(result.publishStatus, "published");
  assert.equal(result.modifiedAt, "new");
  assert.deepEqual(result.liveValues, start.values);
  assert.equal(current.modifiedAt, "old");
});

test("authoritative response never revives a cleared field or reverses a newer status", () => {
  const start: CmsRecord = { id: "article", createdAt: "", modifiedAt: "old", publishStatus: "published", values: { title: "Title", optional: "Old" } };
  const current: CmsRecord = { ...start, publishStatus: "draft", values: { title: "Title" } };
  const saved = { ...start, modifiedAt: "new" };
  const result = mergeRecordResponse(start, current, saved);
  assert.equal(result.values.optional, undefined);
  assert.equal(result.publishStatus, "draft");
});
