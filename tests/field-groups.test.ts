import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { collectionRegistry } from "@three-acts/authoring/cms";
import { groupEditorFields } from "../src/components/editor/field-groups.ts";

describe("editor task grouping", () => {
  it("keeps every field exactly once and preserves registry order within tasks", () => {
    for (const collection of collectionRegistry) {
      const groups = groupEditorFields(collection.fields, true);
      const keys = groups.flatMap((group) => group.fields.map((field) => field.key));
      assert.equal(keys.length, collection.fields.length, collection.id);
      assert.deepEqual(new Set(keys), new Set(collection.fields.map((field) => field.key)), collection.id);
      for (const group of groups) {
        const positions = group.fields.map((field) => collection.fields.indexOf(field));
        assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
      }
    }
  });

  it("places the article body beside title and excerpt rather than among metadata", () => {
    const fields = collectionRegistry.find((collection) => collection.id === "articles")!.fields;
    const groups = groupEditorFields(fields, true);
    assert.deepEqual(groups.find((group) => group.title === "Content")!.fields.map((field) => field.key), ["title", "slug", "excerpt", "body"]);
    assert.deepEqual(groups.find((group) => group.title === "Publishing")!.fields.map((field) => field.key), ["author", "category", "tags", "publishedAt", "readingTime", "featured"]);
  });

  it("uses a collection's named editor sections, in order, whether or not it can be edited", () => {
    const fields = collectionRegistry.find((collection) => collection.id === "composer-examples")!.fields;
    const expected = ["Content", "Details", "Relationships", "Media", "Structured content"];
    assert.deepEqual(groupEditorFields(fields, true).map((group) => group.title), expected);
    assert.deepEqual(groupEditorFields(fields, false).map((group) => group.title), expected);
    assert.deepEqual(groupEditorFields(fields, true).find((group) => group.title === "Structured content")!.fields.map((field) => field.key), ["testimonial", "results", "schemaMarkup"]);
  });

  it("preserves the natural field order for system-generated records", () => {
    const fields = collectionRegistry.find((collection) => collection.id === "form-submissions")!.fields;
    assert.deepEqual(groupEditorFields(fields, false), [{ title: "Details", fields }]);
    assert.deepEqual(groupEditorFields([], true), []);
  });
});
