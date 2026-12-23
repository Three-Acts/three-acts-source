import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ApiRequestError, createApiClient } from "@three-acts/sdk";
import type { ApiFetch } from "@three-acts/sdk/auth";
import { createRestAgencyClient } from "../src/cms/agency-client.ts";
import { createMockAgencyClient, resetMockAgency } from "../src/cms/mock-agency.ts";
import { archiveSiteCopy, deleteWorkspaceCopy, duplicateSiteCopy, siteManagement } from "../src/components/dashboard/site-text.ts";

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
    return Promise.resolve(path.endsWith("/cedar") ? { archivedSites: [] } : {});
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
    ["GET", "/cms/agency/workspaces/cedar", undefined],
    ["DELETE", base, undefined],
    ["POST", `${base}/restore`, undefined]
  ]);
});

test("archiving never sends the delete to an API that would remove the site for good", async () => {
  for (const workspace of [{ key: "cedar", sites: [] }, { archivedSites: null }]) {
    const methods: unknown[] = [];
    const agency = createRestAgencyClient(((_path: string, init?: RequestInit) => {
      methods.push(init?.method);
      return Promise.resolve(workspace);
    }) as ApiFetch);
    await assert.rejects(agency.archiveSite("cedar", "shop"), refused(404, "archive_unavailable"));
    assert.deepEqual(methods, ["GET"]);
  }
  const offline = createRestAgencyClient((async (_path: string, init?: RequestInit) => {
    assert.equal(init?.method, "GET");
    throw new ApiRequestError("network", "network_error", "Offline.");
  }) as ApiFetch);
  await assert.rejects(offline.archiveSite("cedar", "shop"), (error) => error instanceof ApiRequestError && error.kind === "network");
});

test("site actions are offered only when the API can archive", async () => {
  const current = await owner.workspace(key);
  const older = { ...current, archivedSites: undefined };
  assert.deepEqual(siteManagement(current), { manage: true, duplicate: true });
  assert.deepEqual(siteManagement(older), { manage: false, duplicate: false });
  assert.deepEqual(siteManagement(await clientAdmin.workspace(key)), { manage: true, duplicate: false });
  assert.deepEqual(siteManagement({ ...current, setup: { allowed: false, org: "", visibility: "private" } }), { manage: true, duplicate: false });
  assert.deepEqual(siteManagement(await editor.workspace(key)), { manage: false, duplicate: false });
  assert.deepEqual(siteManagement(), { manage: false, duplicate: false });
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
  const archived = await clientAdmin.archiveSite(key, "journal");
  assert.ok(!archived.sites.some(({ slug }) => slug === "journal"));
  const { archivedAt, ...entry } = archived.archivedSites![0];
  assert.deepEqual(entry, { slug: "journal", name: "Journal", siteUrl: "https://journal.cedarhouse.example", archivedBy: "Hannah Reid" }, "newest first");
  assert.ok(Date.now() - Date.parse(archivedAt) < 5000);
  assert.equal(archived.archivedSites!.length, before.archivedSites!.length + 1);
  assert.ok(!("archivedSites" in await editor.workspace(key)));
  await assert.rejects(clientAdmin.createSite(key, { name: "Journal", slug: "journal" }), refused(409));
  const restored = await clientAdmin.restoreSite(key, "journal");
  assert.deepEqual(restored.sites.find(({ slug }) => slug === "journal"), before.sites.find(({ slug }) => slug === "journal"));
  assert.deepEqual(restored.archivedSites, before.archivedSites);
  await assert.rejects(clientAdmin.restoreSite(key, "journal"), refused(404));
});

test("a paused setup says why it stopped, and a retry finishes it", async () => {
  const wholesale = async (agency: typeof owner) => (await agency.workspace("northline-goods")).sites.find(({ slug }) => slug === "wholesale")?.hosting;
  const hosting = await wholesale(owner);
  assert.equal(hosting?.state, "failed");
  assert.equal(hosting?.problem?.message, "GitHub refused the connection.");
  const next = await owner.retrySetup!("northline-goods", "wholesale");
  assert.equal(next.sites.find(({ slug }) => slug === "wholesale")?.hosting?.state, "ready");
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
  assert.match(duplicateSiteCopy("Shop"), /Content, media and website addresses aren’t copied/);
  assert.match(archiveSiteCopy("Shop"), /public website stays online/);
});

test("deleting a workspace counts its archived sites and says they can’t come back", async () => {
  const workspace = { ...await owner.workspace(key), archivedSites: [] };
  const after = "The websites stop receiving content, forms and orders from the CMS; their databases and media stay with your hosting.";
  assert.equal(deleteWorkspaceCopy(workspace), `Cedar House and its 4 sites leave the CMS, and everyone in it loses access. ${after}`);
  assert.equal(deleteWorkspaceCopy({ ...workspace, sites: workspace.sites.slice(1), archivedSites: [{ slug: "journal", name: "Journal", archivedAt: "2026-12-01" }] }),
    `Cedar House, its 3 sites and 1 archived site leave the CMS, and everyone in it loses access. ${after} The archived site can’t be restored afterwards.`);
  const archived = { slug: "a", name: "A", archivedAt: "2026-12-01" };
  assert.equal(deleteWorkspaceCopy({ name: "Cedar House", sites: [], archivedSites: [archived, { ...archived, slug: "b" }] }),
    "Cedar House and its 2 archived sites leave the CMS, and everyone in it loses access. The archived sites can’t be restored afterwards.");
  assert.equal(deleteWorkspaceCopy({ name: "Cedar House", sites: [] }), "Cedar House leaves the CMS, and everyone in it loses access.");
});
