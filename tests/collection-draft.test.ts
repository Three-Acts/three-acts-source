import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiRequestError } from "@three-acts/sdk";
import { applyDraft, collectionDraft, emptyCollection, previewCollection } from "../src/components/site-content/collection-draft.ts";
import { contentFailure } from "../src/components/site-content/content-errors.ts";
import type { FieldDraft } from "../src/lib/field-drafts.ts";
import { schemaChangeProblem, type SchemaCollection } from "../src/cms/site-schema.ts";

const draft = (label: string, type: string, rest: Partial<FieldDraft> = {}): FieldDraft => ({ uid: `row-${label}`, key: "", label, type, ...rest });
const team: SchemaCollection = { id: "custom-team", label: "Team", fields: [
  { key: "office", label: "Office", type: "select", options: [{ value: "cape-town", label: "Cape Town" }] },
  { key: "bio", label: "Bio", type: "textarea", format: "rich-text" }
] };

test("a new collection gets its ID, keys and choice values from the names", () => {
  const { collections, problems, saved } = applyDraft({ ...emptyCollection(), label: " Team ", fields: [
    draft("Bio", "rich-text", { helpText: " A short introduction " }), draft("Start date", "datetime", { required: true }),
    draft("Level", "select", { options: [{ label: "Senior", value: "" }, { label: "Junior", value: "" }] }),
    draft("Colleague", "reference", { collectionId: "custom-team", cardinality: "multiple" })
  ] }, [team]);
  assert.equal(saved.id, "custom-team-2");
  assert.deepEqual(problems, { label: "You already have a collection called Team." });
  assert.deepEqual(collections[1].fields, [
    { key: "bio", label: "Bio", type: "textarea", format: "rich-text", helpText: "A short introduction" },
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
  const { problems } = applyDraft({ id: "", label: "Events", fields: [
    draft("", "text"), draft("Kind", "select"), draft("Venue", "reference"), draft("Notes", "text", { helpText: "One\ntwo" }),
    draft("Size", "select", { options: [{ label: "Small", value: "" }, { label: "small", value: "" }, { label: "", value: "" }] })
  ] }, [team]);
  assert.deepEqual(problems, {
    "row-": "Give the field a name.",
    "row-Kind.options": "Add at least one choice.",
    "row-Venue.collectionId": "Choose which collection it links to.",
    "row-Notes.helpText": "Use one line of up to 160 characters.",
    "row-Size.options.1": "This choice is already in the list.",
    "row-Size.options.2": "Enter a choice or remove it."
  });
});

test("the website's own collection names are taken too", () => {
  const problems = (label: string) => applyDraft({ ...emptyCollection(), label }, [team], { taken: ["Articles"] }).problems;
  assert.deepEqual(problems("articles "), { label: "You already have a collection called articles." });
  assert.deepEqual(problems("Events"), {});
});

test("a saved field is only required once every item has it", () => {
  const edited = collectionDraft(team);
  edited.fields = edited.fields.map((field) => ({ ...field, required: true }));
  const problems = (empty?: string) => applyDraft(edited, [team], empty === undefined ? {} : { items: (key) => ({ empty: key === empty, paragraphs: false }) }).problems;
  assert.deepEqual(problems("bio"), { "bio.required": "“Bio” is empty in some items. Fill it in everywhere before you make it required." });
  assert.deepEqual(problems(""), {});
  assert.deepEqual(problems(), {}, "saving checks it when the items aren't loaded");
});

test("the preview shows a field before it has a name, and only the choices with one", () => {
  const { saved } = applyDraft({ id: "", label: "", fields: [draft("", "text"), draft("Size", "select", { options: [{ label: "Small", value: "" }, { label: "", value: "" }] })] }, []);
  const [, , unnamed, size] = previewCollection(saved).fields;
  assert.equal(unnamed.label, "Field name");
  assert.deepEqual("options" in size && size.options, [{ label: "Small", value: "small" }]);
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
  assert.equal(failure(409, "field_is_empty", "“Photo” is empty in some items.").message, "“Photo” is empty in some items.");
  assert.deepEqual(failure(500, "internal"), { message: "fallback" });
  assert.deepEqual(contentFailure(new TypeError("x is undefined"), "fallback"), { message: "fallback" });
});

test("site schemas support large sets of collections and fields, with the usual key checks", () => {
  const collections = Array.from({ length: 32 }, (_, i) => ({
    id: `custom-section-${i}`, label: `Section ${i}`,
    fields: Array.from({ length: 48 }, (_, j) => ({ key: `line${j}`, label: `Line ${j}`, type: "text" as const }))
  }));
  assert.ok(JSON.stringify(collections).length > 65536);
  assert.equal(schemaChangeProblem([], collections), undefined);
  collections[31].fields[47].key = "line1";
  assert.match(schemaChangeProblem([], collections)!, /field key/);
});
