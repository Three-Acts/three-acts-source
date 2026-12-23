import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { ApiRequestError } from "@three-acts/sdk";
import { createRestAgencyClient } from "../src/cms/agency-client.ts";
import { createMockAgencyClient, resetMockAgency } from "../src/cms/mock-agency.ts";
import { mockCmsBackend } from "../src/cms/mock-adapter.ts";
import { resetMockSiteContent } from "../src/cms/mock-site-store.ts";
import type { SchemaCollection } from "../src/cms/site-schema.ts";

Object.defineProperty(globalThis, "window", { configurable: true, value: { setTimeout: globalThis.setTimeout, location: { origin: "http://localhost" } } });
const site = ["cedar-house", "shop"] as const;
const owner = createMockAgencyClient(() => "person-cameron").siteContent;
const editor = createMockAgencyClient(() => "person-daniel").siteContent;
const refused = (status: number, code?: string) => (error: unknown) =>
  error instanceof ApiRequestError && error.status === status && (!code || error.code === code);

beforeEach(() => {
  resetMockAgency();
  resetMockSiteContent();
});

test("the REST client sends the API's exact requests", async () => {
  const calls: unknown[] = [];
  const { siteContent } = createRestAgencyClient(async <T>(path: string, init?: RequestInit) => {
    calls.push([init?.method, path, init?.body ? JSON.parse(String(init.body)) : undefined]);
    return {} as T;
  });
  const base = "/cms/agency/workspaces/a%20b/sites/main/";
  await siteContent.schema("a b", "main");
  await siteContent.updateSchema("a b", "main", 2, []);
  await siteContent.removeFromSchema("a b", "main", { expectedVersion: 3, collectionId: "custom-a", kind: "field", fieldKey: "photo" });
  await siteContent.forms("a b", "main");
  await siteContent.updateForms("a b", "main", { expectedVersion: 1, recipients: { default: [], forms: {} } });
  await siteContent.usage("a b", "main");
  assert.deepEqual(calls, [
    ["GET", base + "schema", undefined],
    ["PATCH", base + "schema", { expectedVersion: 2, collections: [] }],
    ["POST", base + "schema/remove", { expectedVersion: 3, collectionId: "custom-a", kind: "field", fieldKey: "photo", confirm: true }],
    ["GET", base + "forms", undefined],
    ["PATCH", base + "forms", { expectedVersion: 1, recipients: { default: [], forms: {} } }],
    ["GET", base + "usage", undefined]
  ]);
});

test("a new site has no collections, and only the agency's administrators define them", async () => {
  assert.deepEqual(await owner.schema(...site), { version: 0, collections: [] });
  await assert.rejects(editor.schema(...site), refused(403));
  await assert.rejects(editor.updateSchema(...site, 0, []), refused(403));
  await assert.rejects(editor.forms(...site), refused(403));
  await assert.rejects(editor.usage(...site), refused(403));
  await assert.rejects(owner.schema("cedar-house", "missing"), refused(404));
});

test("a saved collection takes items at once, and can't be removed while they use it", async () => {
  const team: SchemaCollection = { id: "custom-team", label: "Team", fields: [
    { key: "photo", label: "Photo", type: "image" }, { key: "role", label: "Role", type: "text" }
  ] };
  const offices: SchemaCollection = { id: "custom-offices", label: "Offices", fields: [{ key: "people", label: "People", type: "reference", collectionId: "custom-team" }] };
  assert.equal((await owner.updateSchema(...site, 0, [team, offices])).version, 1);
  await assert.rejects(owner.updateSchema(...site, 0, []), refused(409, "schema_changed"));
  await assert.rejects(owner.updateSchema(...site, 1, []), refused(422));

  const { data } = mockCmsBackend;
  assert.equal((await data.listCollections()).find(({ id }) => id === "custom-team")?.label, "Team");
  const item = await data.createRecord("custom-team", { title: "Ada", slug: "ada", role: "Engineer" });
  const remove = (version: number, collectionId: string, fieldKey?: string) => owner.removeFromSchema(...site,
    fieldKey ? { expectedVersion: version, collectionId, kind: "field", fieldKey } : { expectedVersion: version, collectionId, kind: "collection" });
  await assert.rejects(remove(1, "custom-team", "role"), refused(409, "schema_in_use"));
  await assert.rejects(remove(1, "custom-team"), refused(409, "schema_reference"));
  assert.equal((await remove(1, "custom-team", "photo")).collections[0].fields.length, 1);
  await remove(2, "custom-offices");
  await assert.rejects(remove(3, "custom-team"), refused(409, "schema_in_use"));
  await data.deleteRecord("custom-team", item.id);
  assert.deepEqual((await remove(3, "custom-team")).collections, []);
});

test("forms save definitions and recipients separately, and count what the site sent", async () => {
  const before = await owner.forms(...site);
  assert.equal(before.version, 0);
  assert.ok(before.seen.some(({ id, count }) => id === "contact" && count > 0));
  const quote = { id: "custom-quote", label: "Quote", fields: [], enabled: false };
  await owner.updateForms(...site, { expectedVersion: 0, definitions: [quote] });
  const saved = await owner.updateForms(...site, { expectedVersion: 1, recipients: { default: ["Hello@Studio.example"], forms: { contact: [] } } });
  assert.deepEqual(saved.definitions, [quote]);
  assert.deepEqual(saved.recipients, { default: ["hello@studio.example"], forms: { contact: [] } });
  await assert.rejects(owner.updateForms(...site, { expectedVersion: 1, definitions: [] }), refused(409, "forms_changed"));
  await assert.rejects(owner.updateForms(...site, { expectedVersion: 2, recipients: { default: ["x"], forms: {} } }), refused(422));
  // The mock site's website sends this one already, so a definition for it can't go while its messages stay.
  const job = { id: "custom-job-application", label: "Job application", fields: [] };
  await owner.updateForms(...site, { expectedVersion: 2, definitions: [quote, job] });
  await assert.rejects(owner.updateForms(...site, { expectedVersion: 3, definitions: [quote] }), refused(409, "form_in_use"));
  await owner.updateForms(...site, { expectedVersion: 3, definitions: [job] });
  const usage = await owner.usage(...site);
  assert.equal(usage.submissions, saved.seen.reduce((total, { count }) => total + count, 0));
  assert.ok(usage.records > 0 && usage.bytes > 0);
});

test("a developer's own address setting lasts until addresses are saved here", async () => {
  const session = new Map([["three-acts:mock-form-inbox", "1"]]);
  Object.assign(globalThis.window, { sessionStorage: { getItem: (key: string) => session.get(key) ?? null, setItem: (key: string, value: string) => session.set(key, value) } });
  const before = await owner.forms(...site);
  assert.deepEqual([before.environmentInbox, before.recipients], [true, { default: [], forms: {} }]);
  const renamed = await owner.updateForms(...site, { expectedVersion: before.version, definitions: [{ id: "custom-visit", label: "Visit", fields: [] }] });
  assert.equal(renamed.environmentInbox, true);
  const saved = await owner.updateForms(...site, { expectedVersion: renamed.version, recipients: { default: ["a@b.co"], forms: {} } });
  assert.equal("environmentInbox" in saved, false);
  session.clear();
});
