import assert from "node:assert/strict";
import test from "node:test";
import { canEdit, displayValue, liveChange, type LiveItem } from "../src/cms/live-values.ts";

const item: LiveItem = { label: "Winter workshop", key: "winter", capacity: 10, available: 4, version: 7, editable: true, value: 5 };

test("a change sends the reviewed version and only changed fields", () => {
  assert.deepEqual(liveChange(item, "5", "10"), {});
  assert.deepEqual(liveChange(item, "5", "6").patch, { key: "winter", version: 7, capacity: 6 });
  assert.deepEqual(liveChange(item, "0", "10").patch, { key: "winter", version: 7, value: 0 });
  assert.equal(liveChange({ ...item, value: true }, "false", "10").patch?.value, false);
  assert.equal(liveChange({ ...item, value: "old" }, "", "10").patch?.value, "");
  assert.equal(liveChange({ ...item, editable: false }, "4", "9").patch, undefined);
});

test("a client can adjust capacity without replacing structured content", () => {
  const value = { rate: 4 };
  assert.deepEqual(liveChange({ ...item, value }, "example", "8").patch, { key: "winter", version: 7, capacity: 8 });
  assert.equal(displayValue(null, true), "Managed by agency");
  assert.deepEqual(liveChange({ ...item, redacted: true, value: null }, "", "8").patch, { key: "winter", version: 7, capacity: 8 });
  assert.equal(displayValue(value), "Managed by agency");
  assert.equal(canEdit({ ...item, value, capacity: null, available: null }), false);
  for (const capacity of ["", "6.1", "-1", "5", "1e3", "2147483648"]) assert.ok(liveChange(item, "5", capacity).error);
  for (const input of ["", "  ", "NaN", "Infinity", "0xff", "1e9999"]) assert.ok(liveChange(item, input, "10").error);
});
