import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ApiRequestError, createApiClient } from "@three-acts/sdk";
import type { ApiFetch } from "@three-acts/sdk/auth";
import { createRestAgencyClient } from "../src/cms/agency-client.ts";
import { createMockAgencyClient, resetMockAgency } from "../src/cms/mock-agency.ts";
import { archiveSiteCopy, duplicateSiteCopy } from "../src/components/dashboard/site-text.ts";

const key = "cedar-house";
const refused = (status: number, code?: string) => (error: unknown) =>
  error instanceof ApiRequestError && error.status === status && (!code || error.code === code);
const owner = createMockAgencyClient(() => "person-cameron");
const clientAdmin = createMockAgencyClient(() => "person-hannah");
const editor = createMockAgencyClient(() => "person-daniel");

afterEach(() => resetMockAgency());

test("site management calls the agency routes", async () => {
  const calls: unknown[] = [];
  const apiFetch = ((path: string, init?: RequestInit) => {
    calls.push([init?.method, path, init?.body ? JSON.parse(String(init.body)) : undefined]);
    return Promise.resolve({});
  }) as ApiFetch;
  const agency = createRestAgencyClient(apiFetch);
  await agency.updateSite("client / west", "shop", { name: "Store" });
  await agency.duplicateSite("cedar", "shop", { name: "Copy", slug: "copy", confirm: true, visibility: "private" });
  await agency.archiveSite("cedar", "shop");
  await agency.restoreSite("cedar", "shop");
  const base = "/cms/agency/workspaces/cedar/sites/shop";
  assert.deepEqual(calls, [
    ["PATCH", "/cms/agency/workspaces/client%20%2F%20west/sites/shop", { name: "Store" }],
    ["POST", `${base}/duplicate`, { name: "Copy", slug: "copy", confirm: true, visibility: "private" }],
    ["DELETE", base, undefined],
    ["POST", `${base}/restore`, undefined]
  ]);
});

test("renaming changes the name only", async () => {
  const before = (await clientAdmin.workspace(key)).sites.find(({ slug }) => slug === "careers")!;
  const next = await clientAdmin.updateSite(key, "careers", { name: "Jobs" });
  assert.deepEqual(next.sites.find(({ slug }) => slug === "careers"), { ...before, name: "Jobs" });
  await assert.rejects(clientAdmin.updateSite(key, "careers", { name: " " }), refused(422));
  await assert.rejects(editor.updateSite(key, "careers", { name: "No" }), refused(403));
});

test("a duplicate copies the setup without the address, for agency admins only", async () => {
  await owner.updateSiteFeatures(key, "shop", ["forms"]);
  const next = await owner.duplicateSite(key, "shop", { name: "Outlet", slug: "outlet" });
  assert.equal(next.sites.find(({ slug }) => slug === "outlet")?.siteUrl, undefined);
  assert.deepEqual((await owner.siteFeatures(key, "outlet")).override, ["forms"]);
  await assert.rejects(owner.duplicateSite(key, "shop", { name: "Outlet", slug: "outlet" }), refused(409, "address_taken"));
  await assert.rejects(clientAdmin.duplicateSite(key, "shop", { name: "Other", slug: "other" }), refused(403));
});

test("an archived site is listed for admins, keeps its address and comes back as it was", async () => {
  const before = await clientAdmin.workspace(key);
  const archived = await clientAdmin.archiveSite(key, "journal") as typeof before & { archivedSites?: { slug: string; name: string }[] };
  assert.ok(!archived.sites.some(({ slug }) => slug === "journal"));
  assert.deepEqual(archived.archivedSites?.map(({ slug, name }) => ({ slug, name })), [{ slug: "journal", name: "Journal" }]);
  assert.ok(!("archivedSites" in await editor.workspace(key)));
  await assert.rejects(clientAdmin.createSite(key, { name: "Journal", slug: "journal" }), refused(409));
  const restored = await clientAdmin.restoreSite(key, "journal");
  assert.deepEqual(restored.sites.find(({ slug }) => slug === "journal"), before.sites.find(({ slug }) => slug === "journal"));
  await assert.rejects(clientAdmin.restoreSite(key, "journal"), refused(404));
});

test("editor access keeps a grant for an archived site only while it stays selected", async () => {
  await clientAdmin.setEditorAccess!(key, "person-daniel", { projects: [], sites: ["journal", "shop"] });
  assert.deepEqual((await editor.workspace(key)).sites.map(({ slug }) => slug), ["journal", "shop"]);
  await clientAdmin.archiveSite(key, "journal");
  const access = async () => (await clientAdmin.members(key)).members.find(({ id }) => id === "person-daniel") as { access?: { sites: string[] } };
  assert.deepEqual((await access()).access?.sites, ["journal", "shop"]);
  await clientAdmin.setEditorAccess!(key, "person-daniel", { projects: [], sites: ["shop"] });
  await assert.rejects(clientAdmin.setEditorAccess!(key, "person-daniel", { projects: [], sites: ["journal", "shop"] }), refused(422));
  await assert.rejects(clientAdmin.inviteMember(key, { email: "new@cedarhouse.example", role: "editor", access: { projects: [], sites: ["journal"] } }), refused(422));
});

test("usage limits tell shared sites from dedicated ones", async () => {
  let response = Response.json({ ok: true, data: { records: 1 } });
  const agency = createRestAgencyClient(createApiClient({ fetch: async () => response }).apiFetch);
  assert.equal(await agency.sharedSite("cedar", "shop"), true);
  response = Response.json({ ok: false, error: { code: "feature_disabled", message: "No shared limits." } }, { status: 404 });
  assert.equal(await agency.sharedSite("cedar", "shop"), false);
  response = Response.json({ ok: false, error: { code: "unavailable", message: "Down." } }, { status: 503 });
  await assert.rejects(agency.sharedSite("cedar", "shop"), refused(503));
});

test("the copy says what duplicating leaves out and that archiving keeps the website online", () => {
  assert.match(duplicateSiteCopy("Shop"), /Content, media, website addresses and saved keys aren’t copied/);
  assert.match(archiveSiteCopy("Shop"), /public website stays online/);
});
