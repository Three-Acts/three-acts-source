import assert from "node:assert/strict";
import { test } from "node:test";
import type { CmsField, CmsRecord, CmsRecordValue } from "../src/cms/types";
import { differsFromLive } from "../src/workspace/state";

const differs = (field: CmsField, live: CmsRecordValue | undefined, value: CmsRecordValue) =>
  differsFromLive({ values: { field: value }, liveValues: live === undefined ? {} : { field: live } } as unknown as CmsRecord, [field]);
const group = (cardinality?: "multiple"): CmsField => ({ key: "field", label: "Group", type: "object", cardinality, fields: [
  { key: "open", label: "Open", type: "boolean" }, { key: "street", label: "Street", type: "text" }, { key: "from", label: "From", type: "datetime" }
] });

test("a group matches its live copy when its fields do, whatever was added or moved since", () => {
  const live = { id: "a", values: { street: "Main", from: "2026-11-06T10:00:00+00:00" } };
  const same = { id: "a", values: { open: false, street: "Main", from: "2026-11-06T10:00:00.000Z" } };
  const edited = { id: "a", values: { ...same.values, street: "Side" } };
  const list = (...items: object[]) => JSON.stringify(items.map((item) => JSON.stringify(item)));
  assert.equal(differs(group(), JSON.stringify(live), JSON.stringify(same)), false);
  assert.equal(differs(group(), JSON.stringify(live), JSON.stringify(edited)), true);
  assert.equal(differs(group("multiple"), list(live), list(same)), false);
  assert.equal(differs(group("multiple"), list(live), list(edited)), true);
  assert.equal(differs(group("multiple"), list(live), list(same, { ...same, id: "b" })), true);
  assert.equal(differs(group("multiple"), list(live, { ...live, id: "b" }), list({ ...same, id: "b" }, same)), true, "a new order is a change");
});

test("a field added since the last publish matches while it is empty, and dates compare by time", () => {
  assert.equal(differs({ key: "field", label: "On", type: "boolean" }, undefined, false), false);
  assert.equal(differs({ key: "field", label: "On", type: "boolean" }, undefined, true), true);
  assert.equal(differs(group("multiple"), undefined, "[]"), false);
  const dates: CmsField = { key: "field", label: "Dates", type: "datetime", cardinality: "multiple" };
  assert.equal(differs(dates, '["2026-11-06T10:00:00+00:00"]', '["2026-11-06T10:00:00.000Z"]'), false);
  assert.equal(differs(dates, '["2026-11-06T10:00:00+00:00"]', '["2026-11-07T10:00:00.000Z"]'), true);
});

test("a value that is no longer a list or group is compared as it is stored", () => {
  assert.equal(differs(group(), "old text", "old text"), false);
  assert.equal(differs(group(), "old text", "other text"), true);
});

test("a live value whose field has been removed is not a change", () => {
  const title: CmsField = { key: "title", label: "Title", type: "text" };
  const record = { values: { title: "Same" }, liveValues: { title: "Same", removed: "Old" } } as unknown as CmsRecord;
  assert.equal(differsFromLive(record, [title]), false);
  assert.equal(differsFromLive({ ...record, values: { title: "Same", removed: "New" } }, [title]), true);
});
