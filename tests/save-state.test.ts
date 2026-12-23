import assert from "node:assert/strict";
import { test } from "node:test";
import { describeSaveIssue, describeSaveState, planPublishActions, type SaveStateInput } from "../src/components/editor/save-state";
import { idleAutosave } from "../src/workspace/autosave-queue";
import { differsFromLive } from "../src/workspace/state";
import type { CmsField, CmsRecord } from "../src/cms/types";

const base: SaveStateInput = { autosaves: true, autosave: idleAutosave, isDirty: false, isSaving: false, isUploading: false, saveIssue: null, hasConflict: false };

test("save state names what is true now", () => {
  assert.equal(describeSaveState(base).label, "Saved");
  assert.equal(describeSaveState({ ...base, isDirty: true }).label, "Unsaved changes");
  assert.equal(describeSaveState({ ...base, isDirty: true, autosave: { ...idleAutosave, phase: "saving" } }).label, "Saving…");
  assert.equal(describeSaveState({ ...base, isDirty: true, autosave: { phase: "failed", failures: 1, retryInMs: 2000 } }).label, "Couldn't save");
  assert.equal(describeSaveState({ ...base, isDirty: true, hasConflict: true, saveIssue: "changed elsewhere" }).kind, "conflict");
  // A save in progress wins over an older failure message.
  assert.equal(describeSaveState({ ...base, isSaving: true, saveIssue: "offline" }).label, "Saving…");
  // Explicit-save collections keep the round-1 wording.
  assert.equal(describeSaveState({ ...base, autosaves: false, saveIssue: "offline" }).label, "Changes not saved");
  assert.equal(describeSaveState({ ...base, saveIssue: "deleted", saveIssueKind: "missing", autosave: { phase: "paused", failures: 1, retryInMs: null } }).kind, "missing");
  assert.match(describeSaveIssue("missing", "Unknown record", true), /save them as a new item/);
  assert.equal(describeSaveIssue("session", "Your session ended.", true), "Your session ended before this draft was saved. Select Retry to save your changes.");
});

test("publish actions are contextual and never offer a no-op", () => {
  assert.deepEqual(planPublishActions("not_published", false, false), { effectiveStatus: "not_published", primary: "queue", secondary: [] });
  assert.deepEqual(planPublishActions("draft", true, true), { effectiveStatus: "draft", primary: "queue", secondary: ["unpublish"] });
  assert.deepEqual(planPublishActions("draft", false, false), { effectiveStatus: "draft", primary: "queue", secondary: [] });
  assert.deepEqual(planPublishActions("queued_to_publish", true, true), { effectiveStatus: "queued_to_publish", primary: null, secondary: ["unqueue", "unpublish"] });
  assert.deepEqual(planPublishActions("queued_to_publish", false, false), { effectiveStatus: "queued_to_publish", primary: null, secondary: ["unqueue"] });
  assert.deepEqual(planPublishActions("published", true, false), { effectiveStatus: "published", primary: null, secondary: ["unpublish"] });
  // Edited but not yet saved: already a draft in waiting, so Queue is offered.
  assert.deepEqual(planPublishActions("published", true, true), { effectiveStatus: "draft", primary: "queue", secondary: ["unpublish"] });
});

test("live comparison matches the API's empty-value semantics", () => {
  const fields: CmsField[] = [{ key: "title", label: "Title", type: "text" }, { key: "date", label: "Date", type: "datetime" }, { key: "featured", label: "Featured", type: "boolean" }];
  const record = (values: CmsRecord["values"], liveValues: CmsRecord["liveValues"]): CmsRecord => ({ id: "r", createdAt: "", modifiedAt: "", publishStatus: "draft", values, liveValues });
  assert.equal(differsFromLive(record({ title: "A", empty: "" }, { title: "A" }), fields), false, "missing and empty are the same");
  assert.equal(differsFromLive(record({ title: "A", gallery: null }, { title: "A", gallery: "" }), fields), false);
  assert.equal(differsFromLive(record({ title: "B" }, { title: "A" }), fields), true);
  assert.equal(differsFromLive(record({ title: "A" }, null), fields), false, "no live version, nothing to differ from");
  // As the database writes them, against what a save writes.
  const live = { title: "A", date: "2026-11-06T10:00:00+00:00" };
  assert.equal(differsFromLive(record({ title: "A", date: "2026-11-06T10:00:00.000Z", featured: false }, live), fields), false, "another form of the same values");
  assert.equal(differsFromLive(record({ title: "A", date: "2026-11-06T10:00:01.000Z" }, live), fields), true);
  assert.equal(differsFromLive(record({ ...live, featured: true }, live), fields), true);
});
