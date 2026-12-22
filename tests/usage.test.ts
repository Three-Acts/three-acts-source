import assert from "node:assert/strict";
import { test } from "node:test";
import { usageMeters } from "../src/lib/usage.ts";

const limits = { maxRecords: 3000, maxBytes: 8 * 1024 * 1024, maxSubmissions: 10_000 };

test("usage warns from 80% and only reads as full at the limit", () => {
  const levels = (records: number) => usageMeters({ records, bytes: 0, submissions: 0, ...limits })[0];
  assert.deepEqual([levels(2399).level, levels(2400).level, levels(2999).level, levels(3000).level], ["ok", "near", "near", "full"]);
  assert.equal(levels(2999).percent, 99);
  assert.equal(levels(3500).percent, 100);
  assert.equal(levels(0).percent, 0);
  assert.equal(levels(2399).advice, undefined);
  assert.match(levels(2400).advice!, /Delete items/);
  assert.equal(levels(2400).used, "2,400 of 3,000");
});

test("each limit is measured on its own", () => {
  const meters = usageMeters({ records: 1, bytes: 7 * 1024 * 1024, submissions: 10_000, ...limits });
  assert.deepEqual(meters.map(({ level }) => level), ["ok", "near", "full"]);
  assert.match(meters[2].advice!, /being refused/);
});
