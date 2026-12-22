import assert from "node:assert/strict";
import { test } from "node:test";
import { validateFieldValue } from "../src/cms/types.ts";
import { newCollectionId, newFieldKey, schemaChangeProblem, schemaProblems, toCollection, type SchemaCollection } from "../src/cms/site-schema.ts";
import { addressProblem, formProblems, newFormFieldKey, newFormId, recipientsProblem } from "../src/cms/site-forms.ts";
import { choiceValueFrom } from "../src/lib/field-keys.ts";

const team: SchemaCollection = { id: "custom-team", label: "Team", fields: [{ key: "photo", label: "Photo", type: "image" }] };

test("keys come from the names people type and stay unique and unreserved", () => {
  assert.equal(newFieldKey("Opening hours", []), "openingHours");
  assert.equal(newFieldKey("Café & Bar", []), "cafeBar");
  assert.equal(newFieldKey("2024 results", []), "field2024Results");
  assert.equal(newFieldKey("日本語", []), "field");
  assert.equal(newFieldKey("Title", []), "title2");
  assert.equal(newFieldKey("Created at", []), "createdAt2");
  assert.equal(newFieldKey("Constructor", []), "constructor2");
  assert.equal(newFieldKey("Photo", team.fields), "photo2");
  assert.ok(newFieldKey("A very long label that keeps on going well past the limit", []).length <= 32);
  assert.equal(newCollectionId("Team", []), "custom-team");
  assert.equal(newCollectionId("Team", [team]), "custom-team-2");
  assert.equal(newCollectionId("2024 awards", []), "custom-item-2024-awards");
  assert.match(newCollectionId("An extremely long collection name, much too long", []), /^custom-[a-z0-9-]{1,32}$/);
  assert.equal(choiceValueFrom("In stock", (value) => value !== "in-stock"), "in-stock-2");
  assert.equal(newFormFieldKey("Email", []), "email2");
  assert.equal(newFormId("Quote", ["custom-quote"]), "custom-quote-2");
  assert.equal(newFormId("Other forms", []), "custom-other-forms-2");
});

test("definitions become the collections the API serves", () => {
  const { tableName, fields } = toCollection({ id: "custom-team-members", label: " Team members ", fields: [
    { key: "photo", label: "Photo", type: "image", required: true },
    { key: "brochure", label: "Brochure", type: "file" },
    { key: "website", label: "Website", type: "link" },
    { key: "level", label: "Level", type: "select", options: [{ value: "junior", label: "Junior" }] },
    { key: "manager", label: "Manager", type: "reference", collectionId: "custom-team-members", cardinality: "multiple" },
    { key: "bio", label: "Bio", type: "textarea", format: "rich-text" }
  ] });
  assert.equal(tableName, "cms_extra_team_members");
  assert.deepEqual(fields.slice(2), [
    { key: "photo", label: "Photo", required: true, type: "image", bucket: "cms-assets", accept: "image/*" },
    { key: "brochure", label: "Brochure", type: "file", bucket: "cms-assets" },
    { key: "website", label: "Website", type: "link", fragments: false },
    { key: "level", label: "Level", type: "select", options: [{ value: "junior", label: "Junior" }] },
    { key: "manager", label: "Manager", type: "reference", collectionId: "custom-team-members", cardinality: "multiple" },
    { key: "bio", label: "Bio", type: "textarea", format: "rich-text" }
  ]);
  const link = fields.find(({ key }) => key === "website")!;
  assert.throws(() => validateFieldValue(link, "#top"), /site path/);
  assert.match(String(validateFieldValue(link, "/contact")), /contact/);
});

test("problems name the collection or field to fix", () => {
  assert.deepEqual(schemaProblems([team]), {});
  const problems = schemaProblems([
    { id: "custom-a", label: "Team", fields: [
      { key: "a", label: "Title", type: "text" },
      { key: "b", label: "Level", type: "select", options: [] },
      { key: "c", label: "Office", type: "reference", collectionId: "custom-gone" },
      { key: "d", label: "", type: "text" }
    ] },
    { id: "custom-b", label: "team", fields: [] }
  ]);
  assert.deepEqual(Object.keys(problems), ["custom-a.a", "custom-a.b", "custom-a.c", "custom-a.d", "custom-b"]);
});

test("a form's saved questions aren't checked again until they're renamed", () => {
  const form = { id: "custom-a", label: "Quote", fields: [{ key: "x", label: "Size", type: "text" as const }, { key: "y", label: "size", type: "text" as const }] };
  assert.deepEqual(formProblems({ ...form, enabled: false }, [form]), {});
  assert.deepEqual(Object.keys(formProblems(form, [])), ["y"]);
  assert.deepEqual(Object.keys(formProblems({ ...form, fields: [...form.fields, { key: "z", label: "Size", type: "text" }] }, [form])), ["z"]);
});

test("a saved definition can grow and be renamed, never retyped or cut", () => {
  const change = (fields: SchemaCollection["fields"]) => schemaChangeProblem([team], [{ ...team, fields }]);
  assert.equal(change([{ ...team.fields[0], label: "Portrait" }, { key: "bio", label: "Bio", type: "textarea" }]), undefined);
  assert.match(change([]) ?? "", /guarded removal/);
  assert.match(change([{ ...team.fields[0], type: "file" }]) ?? "", /migration/);
  assert.match(change([{ ...team.fields[0], required: true }]) ?? "", /migration/);
  assert.match(change([...team.fields, { key: "bio", label: "Bio", type: "text", required: true }]) ?? "", /backfill/);
  assert.match(schemaChangeProblem([team], []) ?? "", /removal/);
  const level = (labels: string[]): SchemaCollection[] => [{ id: "custom-x", label: "X", fields: [{ key: "level", label: "Level", type: "select", options: labels.map((label) => ({ label, value: label.toLowerCase() })) }] }];
  assert.equal(schemaChangeProblem(level(["A", "B"]), level(["C", "B", "A"])), undefined);
  assert.match(schemaChangeProblem(level(["A", "B"]), level(["A"])) ?? "", /Keep every existing option/);
});

test("form questions and addresses are checked before saving", () => {
  assert.deepEqual(formProblems({ id: "custom-a", label: "", fields: [{ key: "a", label: "Size", type: "text" }, { key: "b", label: "size", type: "select" }] }, []),
    { label: "Enter a name.", b: "This form already asks that." });
  assert.match(addressProblem("nobody", []) ?? "", /full email address/);
  assert.match(addressProblem("A@b.co", ["a@b.co"]) ?? "", /already/);
  assert.match(addressProblem("f@b.co", ["a@b.co", "b@b.co", "c@b.co", "d@b.co", "e@b.co"]) ?? "", /up to 5/);
  assert.deepEqual(recipientsProblem({ default: ["a@b.co"], forms: { contact: [], "custom-x": ["b@b.co"] } }), undefined);
  assert.equal(recipientsProblem({ default: [], forms: { "custom-x": ["b"] } })?.field, "recipients.forms.custom-x");
  assert.equal(recipientsProblem({ default: [], forms: { "custom-other-forms": [] } })?.field, "recipients.forms");
});
