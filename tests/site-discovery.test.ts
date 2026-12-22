import assert from "node:assert/strict";
import test from "node:test";
import { mockCmsBackend, mockPreviewSnapshot } from "../src/cms/mock-adapter";

test("mock discovery and consent settings preserve the current live copy until published", async () => {
  Object.defineProperty(globalThis, "window", { configurable: true, value: { setTimeout } });
  const { data } = mockCmsBackend;
  const settings = (await data.listCollections()).find(collection => collection.id === "site-settings")!;
  for (const key of ["analyticsPaused", "analyticsConsent", "blockAiSearch", "blockAiTraining", "hideLlmsTxt"]) {
    assert.equal(settings.fields.find(field => field.key === key)?.type, "boolean");
  }
  const [original] = (await data.listRecords(settings.id, {})).records;
  const values = { ...original.values, faqLanguages: "fr, de", analyticsPaused: true, analyticsConsent: false, blockAiSearch: true, hideLlmsTxt: true };
  const edit = await data.saveRecord(settings.id, { ...original, publishStatus: "queued_to_publish", values });
  assert.equal(edit.liveValues?.analyticsPaused, false);
  assert.equal(edit.liveValues?.hideLlmsTxt, false);
  assert.equal(edit.values.analyticsId, original.values.analyticsId);
  const preview = mockPreviewSnapshot()[settings.id][0].values;
  assert.equal(preview.blockAiSearch, true);
  assert.equal(preview.blockAiTraining, false);
  assert.equal(preview.analyticsPaused, undefined);
  await data.publishQueued(settings.id);
  assert.deepEqual((await data.getRecord(settings.id, edit.id)).liveValues, values);
});
