import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { collectionRegistry, type CmsRecord } from "@three-acts/authoring/cms";
import { buildReferenceLabelIndex, referenceColumns, resolveReferenceLabel } from "../src/lib/reference-labels.ts";

const authors = collectionRegistry.find((collection) => collection.id === "authors")!;
const articles = collectionRegistry.find((collection) => collection.id === "articles")!;
function record(name: string, slug: string): CmsRecord {
  return { id: name, values: { name, slug }, publishStatus: "draft", createdAt: "", modifiedAt: "" };
}
const index = buildReferenceLabelIndex(authors, [record("Maya Rosenberg", "maya-rosenberg")], "slug");

describe("reference labels", () => {
  it("shows the target title for a stored slug", () => {
    assert.deepEqual(resolveReferenceLabel(index, "maya-rosenberg"), { kind: "label", label: "Maya Rosenberg", value: "maya-rosenberg" });
  });

  it("flags a value the loaded target does not have as missing, keeping the raw value", () => {
    assert.deepEqual(resolveReferenceLabel(index, "gone-author"), { kind: "missing", value: "gone-author" });
  });

  it("never claims missing before the target has loaded", () => {
    assert.deepEqual(resolveReferenceLabel(undefined, "maya-rosenberg"), { kind: "raw", value: "maya-rosenberg" });
  });

  it("treats blank and nullish values as empty", () => {
    for (const value of ["", "  ", null, undefined]) assert.deepEqual(resolveReferenceLabel(index, value), { kind: "empty" });
  });

  it("finds reference columns from the registry, only when the column is listed", () => {
    assert.deepEqual([...referenceColumns(articles)], [
      ["author", { collectionId: "authors", valueField: "slug" }],
      ["category", { collectionId: "article-categories", valueField: "slug" }]
    ]);
    assert.deepEqual(referenceColumns({ fields: articles.fields, listColumns: [] }).size, 0);
  });
});
