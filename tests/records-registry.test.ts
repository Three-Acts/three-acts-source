import assert from "node:assert/strict";
import { test } from "node:test";
import { collectionRegistry } from "@three-acts/authoring/cms";
import type { CmsCollection } from "../src/cms/types";
import { createDefaultsFor, sourceDescription } from "../src/lib/records";

// Final review N8: no collection-id keyed copy or defaults in the CMS; the
// registry says where records come from and what a new one starts with.

test("source copy comes from the collection definition, not its id (N8)", () => {
  const collection = { id: "web-orders", label: "Web orders", tableName: "web_orders", mode: "data", recordSource: "site", sourceDescription: "Placed at checkout.", fields: [], listColumns: [] } as unknown as CmsCollection;
  assert.equal(sourceDescription(collection), "Placed at checkout.");
  assert.equal(sourceDescription({ ...collection, sourceDescription: undefined }), "Web orders are created by the site, not in the CMS.");
});

test("create defaults come from the collection definition, limited to its fields (N8)", () => {
  const collection = { id: "reviews-2", label: "Reviews", tableName: "r", mode: "data", createDefaults: { source: "manual", ghost: 1 }, fields: [{ key: "source", label: "Source", type: "text" }], listColumns: [] } as unknown as CmsCollection;
  assert.deepEqual(createDefaultsFor(collection), { source: "manual" });
});

test("the registry carries what the id maps used to (N8)", () => {
  const byId = new Map(collectionRegistry.map((collection) => [collection.id, collection as CmsCollection & { sourceDescription?: string }]));
  assert.equal(createDefaultsFor(byId.get("product-reviews")!).source, "manual");
  assert.equal(createDefaultsFor(byId.get("redirect-rules")!).statusCode, "301");
  for (const id of ["orders", "customers", "form-submissions"]) {
    assert.ok(byId.get(id)?.sourceDescription, `${id} explains where its records come from`);
  }
});
