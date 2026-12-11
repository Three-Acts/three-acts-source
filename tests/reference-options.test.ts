import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { collectionRegistry, type CmsRecord } from "@three-acts/authoring/cms";
import { referenceOptions } from "../src/components/editor/reference-options.ts";

const authors = collectionRegistry.find((collection) => collection.id === "authors")!;
function record(name: string, slug: string): CmsRecord {
  return { id: name, values: { name, slug }, publishStatus: "draft", createdAt: "", modifiedAt: "" };
}

describe("reference choices", () => {
  it("shows sorted human names while preserving exact slug values", () => {
    const records = [record("Zola Petersen", "zola-petersen"), record("Amara Stone", "amara-stone")];
    assert.deepEqual(referenceOptions(authors, records, "slug"), [
      { label: "Amara Stone", value: "amara-stone" },
      { label: "Zola Petersen", value: "zola-petersen" }
    ]);
    assert.equal(records[0].values.name, "Zola Petersen", "sorting must not mutate backend records");
  });

  it("omits unusable empty targets, deduplicates values, and falls back to the stored value", () => {
    assert.deepEqual(referenceOptions(authors, [record("Unsaved", ""), record("Blank", "  "), record("", "legacy"), record("Duplicate", "legacy")], "slug"), [
      { label: "legacy", value: "legacy" }
    ]);
  });

  it("configures named article and product relationships without changing their storage type", () => {
    for (const [collectionId, fieldKey, target] of [["articles", "author", "authors"], ["articles", "category", "article-categories"], ["products", "category", "product-categories"]]) {
      const field = collectionRegistry.find((collection) => collection.id === collectionId)!.fields.find((item) => item.key === fieldKey)!;
      assert.equal(field.type, "text");
      assert.ok("reference" in field);
      assert.deepEqual(field.reference, { collectionId: target, valueField: "slug" });
    }
  });
});

// Typed references use record identity, while existing article references keep slugs.
it("uses stable record IDs for typed reference choices", () => {
  const target = { ...record("Cedar House", "cedar-house"), id: "client-cedar" };
  assert.deepEqual(referenceOptions(authors, [target]), [{ label: "Cedar House", value: "client-cedar" }]);
  assert.deepEqual(referenceOptions(authors, [target], "$id"), [{ label: "Cedar House", value: "client-cedar" }]);
  assert.equal(referenceOptions(authors, [target], "slug")[0].value, "cedar-house");
});
