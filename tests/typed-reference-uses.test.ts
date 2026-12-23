import assert from "node:assert/strict";
import { test } from "node:test";
import type { CmsCollection, CmsRecord } from "../src/cms/types";
import { loadTypedReferenceUses, mergeReferenceUses, typedReferenceSources, typedReferenceUses } from "../src/lib/typed-reference-uses";
import { describeDeleteImpact } from "../src/lib/reference-uses";

const collection: CmsCollection = {
  id: "projects", label: "Projects", tableName: "projects", titleField: "title", listColumns: [],
  fields: [
    { key: "title", type: "text", label: "Title" },
    { key: "lead", type: "reference", label: "Lead", collectionId: "people" },
    { key: "team", type: "object", label: "Team", cardinality: "multiple", fields: [
      { key: "members", type: "reference", label: "Members", cardinality: "multiple", collectionId: "people" }
    ] }
  ]
};

function record(id: string, values: CmsRecord["values"], liveValues: CmsRecord["values"] | null = null): CmsRecord {
  return { id, values, liveValues, publishStatus: "draft", createdAt: "c", modifiedAt: "m" };
}

test("typed incoming relations find nested/multiple references and preserved live uses once per source item", () => {
  const nested = JSON.stringify([JSON.stringify({ id: "team-1", values: { members: JSON.stringify(["person-a", "person-b"]) } })]);
  const rows = [
    record("p1", { title: "Cedar House", lead: "person-a", team: nested }),
    record("p2", { title: "Previous lead", lead: "person-b" }, { lead: "person-a" }),
    record("p3", { title: "Other project", lead: "person-b" }),
    record("p4", { title: "Malformed legacy object", team: "bad-json" })
  ];
  assert.deepEqual(typedReferenceSources([collection], "people").map((item) => item.id), ["projects"]);
  assert.deepEqual(typedReferenceSources([collection], "services"), []);
  assert.deepEqual(typedReferenceUses(collection, rows, "people", "person-a").map((use) => [use.id, use.title]), [["p1", "Cedar House"], ["p2", "Previous lead"]]);
  assert.deepEqual(typedReferenceUses(collection, rows, "people", "missing"), []);
});

test("incoming items merge across legacy and typed fields without duplicate rows or cross-collection ID collisions", () => {
  const use = { collectionId: "projects", collectionLabel: "Projects", id: "same-id", title: "Cedar House" };
  const other = { collectionId: "articles", collectionLabel: "Articles", id: "same-id", title: "Project story" };
  assert.deepEqual(mergeReferenceUses([use], [use, other]), [use, other]);
});

test("incoming discovery includes custom site collections, skips unrelated collections, and keeps successful reads after a failure", async () => {
  const custom = { ...collection, id: "custom-projects" };
  const unrelated = { ...collection, id: "unrelated", fields: [collection.fields[0]] };
  const calls: string[] = [];
  const lookup = await loadTypedReferenceUses({
    async listRecords(id) {
      calls.push(id);
      if (id === collection.id) throw new Error("Temporary read failure");
      assert.equal(id, "custom-projects");
      return { records: [record("p1", { title: "Internal project" }, { lead: "person-a" })], total: 1 };
    }
  }, [unrelated, collection, custom], "people", "person-a");

  assert.deepEqual(calls, ["projects", "custom-projects"]);
  assert.equal(lookup.complete, false);
  assert.deepEqual(lookup.uses.map(({ collectionId, id }) => [collectionId, id]), [["custom-projects", "p1"]]);
});

test("unpublishing several items warns about typed links to any of them, but not from items going with them (CMS-4)", async () => {
  const people = { ...collection, id: "people", label: "Mentees", fields: [{ key: "mentor", type: "reference" as const, label: "Mentor", collectionId: "people" }] };
  const lookup = await loadTypedReferenceUses({
    async listRecords(id) {
      const records = id === "people"
        ? [record("person-a", { title: "A" }), record("person-b", { mentor: "person-a" }), record("person-c", { mentor: "person-b" })]
        : [record("p1", { title: "Cedar House", lead: "person-b" })];
      return { records, total: records.length };
    }
  }, [collection, people], "people", ["person-a", "person-b"]);
  assert.deepEqual(lookup.uses.map(({ collectionId, id }) => [collectionId, id]), [["projects", "p1"], ["people", "person-c"]]);
  assert.equal(describeDeleteImpact("people", lookup.uses), "Used by 1 project and 1 mentee — their lead and mentor will show as unavailable.");
});
