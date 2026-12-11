import test from "node:test";
import assert from "node:assert/strict";
import { mockCmsBackend } from "../src/cms/mock-adapter";
import { cloneSeedCollections } from "@three-acts/authoring/cms/seed";
import { collectionRegistry, parseMultipleValue, parseObjectValue, type CmsField } from "@three-acts/authoring/cms";

Object.defineProperty(globalThis, "window", { configurable: true, value: { setTimeout: globalThis.setTimeout.bind(globalThis) } });

test("mock editor backend preserves composed data, ordered video and reference identities", async () => {
  const values = cloneSeedCollections()["case-studies"][0].values;
  const created = await mockCmsBackend.data.createRecord("case-studies", { ...values, slug: "mock-portfolio" });
  const films = parseMultipleValue(created.values.films);
  const saved = await mockCmsBackend.data.saveRecord("case-studies", { ...created, values: { ...created.values, films: JSON.stringify([...films].reverse()) } });
  const reloaded = await mockCmsBackend.data.getRecord("case-studies", saved.id);
  assert.equal(reloaded.values.story, values.story);
  assert.deepEqual(parseMultipleValue(reloaded.values.films), [...films].reverse());
  assert.equal(parseObjectValue(reloaded.values.testimonial)?.id, "testimonial-nandi");
  await assert.rejects(mockCmsBackend.data.saveRecord("case-studies", { ...saved, values: { ...saved.values, client: "missing" } }), /missing/);
  await assert.rejects(mockCmsBackend.data.saveRecord("case-studies", { ...saved, values: { ...saved.values, services: '["service-film","service-film"]' } }), /duplicate/);
  const uploaded = await mockCmsBackend.storage.uploadAsset("case-studies", "testimonial.portrait", new File(["image"], "portrait.png", { type: "image/png" }));
  assert.equal(uploaded.fileName, "portrait.png");
});

test("mock create, import and reordered edits protect nested read-only children by stable identity", async () => {
  const collection = collectionRegistry.find((item) => item.id === "case-studies")!;
  const nested: CmsField = { key: "protectedItems", label: "Protected items", type: "object", cardinality: "multiple", fields: [
    { key: "systemValue", label: "System value", type: "text", readOnly: true },
    { key: "name", label: "Name", type: "text" }
  ] };
  const topLevel: CmsField = { key: "protectedTopLevel", label: "Protected top level", type: "text", readOnly: true };
  collection.fields.push(nested, topLevel);
  const createdIds: string[] = [];
  try {
    const submitted = JSON.stringify([
      JSON.stringify({ id: "item-a", values: { systemValue: "forged-a", name: "A" } }),
      JSON.stringify({ id: "item-b", values: { systemValue: "forged-b", name: "B" } })
    ]);
    const created = await mockCmsBackend.data.createRecord(collection.id, { protectedItems: submitted, protectedTopLevel: "forged" });
    createdIds.push(created.id);
    assert.equal(created.values.protectedTopLevel, "");
    const initial = parseMultipleValue(created.values.protectedItems).map((raw) => parseObjectValue(raw)!);
    assert.deepEqual(initial.map((item) => item.values.systemValue), ["", ""]);

    const reordered = JSON.stringify([
      JSON.stringify({ id: "item-b", values: { systemValue: "forged-again", name: "Edited B" } }),
      JSON.stringify({ id: "item-a", values: { systemValue: "forged-again", name: "A" } })
    ]);
    const edited = await mockCmsBackend.data.saveRecord(collection.id, { ...created, values: { ...created.values, protectedItems: reordered } });
    const editedItems = parseMultipleValue(edited.values.protectedItems).map((raw) => parseObjectValue(raw)!);
    assert.deepEqual(editedItems.map((item) => item.values.systemValue), ["", ""]);
    assert.deepEqual(editedItems.map((item) => item.values.name), ["Edited B", "A"]);

    const [imported] = await mockCmsBackend.data.importRecords(collection.id, [{ protectedItems: submitted, protectedTopLevel: "forged" }]);
    createdIds.push(imported.id);
    assert.equal(imported.values.protectedTopLevel, "");
    const importedItems = parseMultipleValue(imported.values.protectedItems).map((raw) => parseObjectValue(raw)!);
    assert.deepEqual(importedItems.map((item) => item.values.systemValue), ["", ""]);
  } finally {
    for (const id of createdIds) await mockCmsBackend.data.deleteRecord(collection.id, id);
    collection.fields.splice(collection.fields.indexOf(nested), 1);
    collection.fields.splice(collection.fields.indexOf(topLevel), 1);
  }
});
