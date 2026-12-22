import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiRequestError } from "@three-acts/sdk";
import { applyDraft, collectionDraft, emptyCollection } from "../src/components/site-content/collection-draft.ts";
import { contentFailure } from "../src/components/site-content/content-errors.ts";
import type { FieldDraft } from "../src/lib/field-drafts.ts";
import { schemaChangeProblem, type SchemaCollection } from "../src/cms/site-schema.ts";

const draft = (label: string, type: string, rest: Partial<FieldDraft> = {}): FieldDraft => ({ uid: `row-${label}`, key: "", label, type, ...rest });
const team: SchemaCollection = { id: "custom-team", label: "Team", fields: [
  { key: "office", label: "Office", type: "select", options: [{ value: "cape-town", label: "Cape Town" }] },
  { key: "bio", label: "Bio", type: "textarea", format: "rich-text" }
] };

test("a new collection gets its ID, keys and choice values from the names", () => {
  const { collections, id, problems } = applyDraft({ ...emptyCollection(), label: " Team ", fields: [
    draft("Bio", "rich-text"), draft("Start date", "datetime", { required: true }),
    draft("Level", "select", { options: [{ label: "Senior", value: "" }, { label: "Junior", value: "" }] }),
    draft("Colleague", "reference", { collectionId: "custom-team", cardinality: "multiple" })
  ] }, [team]);
  assert.equal(id, "custom-team-2");
  assert.deepEqual(problems, { label: "Another collection has this name." });
  assert.deepEqual(collections[1].fields, [
    { key: "bio", label: "Bio", type: "textarea", format: "rich-text" },
    { key: "startDate", label: "Start date", type: "datetime", required: true },
    { key: "level", label: "Level", type: "select", options: [{ label: "Senior", value: "senior" }, { label: "Junior", value: "junior" }] },
    { key: "colleague", label: "Colleague", type: "reference", collectionId: "custom-team", cardinality: "multiple" }
  ]);
});

test("editing keeps saved keys and values, so the API accepts a rename, a reorder and additions", () => {
  assert.deepEqual(applyDraft(collectionDraft(team), [team]).collections, [team]);
  const edited = collectionDraft(team);
  edited.fields = [edited.fields[1], { ...edited.fields[0], label: "Studio", options: [{ value: "cape-town", label: "CPT" }, { value: "", label: "Cape Town" }] }, draft("Office", "text")];
  const { collections, problems } = applyDraft(edited, [team]);
  assert.deepEqual(problems, {});
  assert.deepEqual(collections[0].fields.map(({ key }) => key), ["bio", "office", "office2"]);
  assert.deepEqual(collections[0].fields[1].options, [{ value: "cape-town", label: "CPT" }, { value: "cape-town-2", label: "Cape Town" }]);
  assert.equal(schemaChangeProblem([team], collections), undefined);
});

test("problems point at the row that has to change", () => {
  const { problems } = applyDraft({ id: "", label: "Events", fields: [draft("", "text"), draft("Kind", "select"), draft("Venue", "reference")] }, [team]);
  assert.deepEqual(Object.keys(problems), ["row-", "row-Kind", "row-Venue"]);
});

test("names saved before these rules don't block other edits", () => {
  const events: SchemaCollection = { id: "custom-events", label: "Team", fields: [
    { key: "heading", label: "Title", type: "text" }, { key: "a", label: "Venue", type: "text" }, { key: "b", label: "venue", type: "text" }
  ] };
  const saved = [team, events];
  const edited = collectionDraft(events);
  edited.fields = [...edited.fields, draft("Date", "datetime")];
  const next = applyDraft(edited, saved);
  assert.deepEqual(next.problems, {});
  assert.equal(schemaChangeProblem(saved, next.collections), undefined);
  const problems = (fields: FieldDraft[], label = "Team") => applyDraft({ ...edited, label, fields }, saved).problems;
  assert.deepEqual(Object.keys(problems([...edited.fields, draft("Slug", "text"), draft("Venue", "link")])), ["row-Slug", "row-Venue"], "new fields still need a free name");
  assert.deepEqual(Object.keys(problems([{ ...edited.fields[1], label: "Title" }, ...edited.fields.slice(2)])), ["a"], "and so do renamed ones");
  assert.deepEqual(applyDraft({ ...collectionDraft(team), label: "Events" }, saved).problems, {});
  assert.deepEqual(Object.keys(applyDraft({ ...collectionDraft(team), label: "Staff" }, [{ ...team, label: "People" }, { ...events, label: "Staff" }]).problems), ["label"]);
});

test("refusals are explained without the API's wording", () => {
  const failure = (status: number, code: string, message = "raw") => contentFailure(new ApiRequestError("api", code, message, status), "fallback");
  assert.equal(failure(409, "schema_changed").stale, true);
  assert.match(failure(409, "schema_in_use").message, /Clear it in every item/);
  assert.equal(failure(403, "forbidden").final, true);
  assert.equal(failure(404, "feature_disabled").final, true);
  assert.equal(failure(422, "invalid", "Use a shorter name.").message, "Use a shorter name.");
  assert.deepEqual(failure(500, "internal"), { message: "fallback" });
  assert.deepEqual(contentFailure(new TypeError("x is undefined"), "fallback"), { message: "fallback" });
});
