import assert from "node:assert/strict";
import { test } from "node:test";
import type { ApiFetch } from "@three-acts/sdk/auth";
import { createRestAgencyClient } from "../src/cms/agency-client.ts";

test("Source sends project mutations and optional site association through the workspace API", async () => {
  const workspace = {
    key: "cedar-house",
    sites: [{ slug: "new-site", projectKey: "retail" }],
    projects: [{ key: "retail", name: "Retail", legacy: false }]
  };
  const requests: Array<{ path: string; method?: string; body: unknown }> = [];
  const fetch: ApiFetch = async <T>(path: `/${string}`, init?: RequestInit): Promise<T> => {
    requests.push({
      path,
      method: init?.method,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined
    });
    return workspace as T;
  };
  const agency = createRestAgencyClient(fetch);

  assert.equal(await agency.createProject("cedar-house", { name: "Retail", slug: "retail" }), workspace);
  assert.equal(await agency.renameProject("cedar-house", "retail", { name: "Retail Group" }), workspace);
  assert.equal(await agency.createSite("cedar-house", { name: "New Site", slug: "new-site", projectKey: "retail" }), workspace);
  await agency.createSite("cedar-house", { name: "Blog", slug: "blog" });

  assert.equal(await agency.moveSite("cedar-house", "blog", "retail"), workspace);
  await agency.moveSite("cedar-house", "blog", null);
  assert.equal(await agency.deleteProject("cedar-house", "retail"), workspace);
  assert.deepEqual(requests, [
    { path: "/cms/agency/workspaces/cedar-house/projects", method: "POST", body: { name: "Retail", slug: "retail" } },
    { path: "/cms/agency/workspaces/cedar-house/projects/retail", method: "PATCH", body: { name: "Retail Group" } },
    { path: "/cms/agency/workspaces/cedar-house/sites", method: "POST", body: { name: "New Site", slug: "new-site", projectKey: "retail" } },
    { path: "/cms/agency/workspaces/cedar-house/sites", method: "POST", body: { name: "Blog", slug: "blog" } },
    { path: "/cms/agency/workspaces/cedar-house/sites/blog/project", method: "PATCH", body: { projectKey: "retail" } },
    { path: "/cms/agency/workspaces/cedar-house/sites/blog/project", method: "PATCH", body: { projectKey: null } },
    { path: "/cms/agency/workspaces/cedar-house/projects/retail", method: "DELETE", body: undefined }
  ]);
});

test("moving a managed site leaves provisioning consent and hosting details separate", async () => {
  const calls: unknown[] = [];
  const site = {
    name: "Catalog", slug: "catalog", projectKey: "retail",
    hosting: { state: "ready", stagingUrl: "https://catalog-staging.vercel.app" },
    previewImageUrl: "https://catalog.vercel.app/three-acts-thumbnail.jpg"
  };
  const agency = createRestAgencyClient(async <T>(path: `/${string}`, init?: RequestInit) => {
    calls.push([path, init?.method, JSON.parse(String(init?.body))]);
    return { sites: [site] } as T;
  });
  const input = { name: "Catalog", slug: "catalog", projectKey: "shop", confirm: true, visibility: "public" } as const;
  await agency.availability?.("cedar-house", "catalog", "shop");
  await agency.createSite("cedar-house", input);
  await agency.retrySetup?.("cedar-house", "catalog");
  const moved = await agency.moveSite("cedar-house", "catalog", "retail");
  assert.deepEqual(moved.sites, [site]);
  const base = "/cms/agency/workspaces/cedar-house/sites";
  assert.deepEqual(calls, [
    [base + "/availability", "POST", { slug: "catalog", projectKey: "shop" }],
    [base, "POST", input],
    [base + "/catalog/provision", "POST", { confirm: true }],
    [base + "/catalog/project", "PATCH", { projectKey: "retail" }]
  ]);
});

test("project sharing is an abortable read on the requested workspace and project", async () => {
  const controller = new AbortController();
  const agency = createRestAgencyClient(async <T>(path: `/${string}`, init?: RequestInit) => {
    assert.equal(path, "/cms/agency/workspaces/cedar-house/projects/retail/sharing");
    assert.equal(init?.method ?? "GET", "GET");
    assert.equal(init?.signal, controller.signal);
    assert.equal(init?.body, undefined);
    return null as T;
  });
  assert.equal(await agency.projectSharing?.("cedar-house", "retail", controller.signal), null);
});

test("Source preserves the workspace response from a pre-project API", async () => {
  const legacy = { key: "cedar-house", name: "Cedar House", sites: [{ slug: "main", name: "Main" }] };
  const fetch: ApiFetch = async <T>(path: `/${string}`): Promise<T> =>
    (path.endsWith("/workspaces") ? [legacy] : legacy) as T;
  const agency = createRestAgencyClient(fetch);

  assert.deepEqual(await agency.workspaces(), [legacy]);
  assert.equal(await agency.workspace("cedar-house"), legacy);
});

test("editor invitations apply restrictions immediately and only explicit null restores workspace access", async () => {
  const requests: unknown[] = [];
  const agency = createRestAgencyClient(async <T>(path: `/${string}`, init?: RequestInit) => {
    requests.push([path, init?.method, JSON.parse(String(init?.body))]);
    return {} as T;
  });
  const access = { sites: ["blog"], projects: ["retail"] };
  const input = { email: "member@example.test", role: "editor" as const };
  await agency.inviteMember("studio", { ...input, access });
  await agency.inviteMember("studio", input);
  await agency.setEditorAccess?.("studio", "person/1", access);
  await agency.setEditorAccess?.("studio", "person/1", null);
  assert.deepEqual(requests, [
    ["/cms/agency/workspaces/studio/invitations/scoped", "POST", { ...input, access }],
    ["/cms/agency/workspaces/studio/invitations", "POST", input],
    ["/cms/agency/workspaces/studio/members/person%2F1/access", "PATCH", { access }],
    ["/cms/agency/workspaces/studio/members/person%2F1/access", "PATCH", { access: null }]
  ]);
});

test("a rejected restricted invitation is never retried with wider access", async () => {
  const requests: string[] = [];
  const agency = createRestAgencyClient(async path => {
    requests.push(path);
    throw new Error("Unsupported");
  });
  await assert.rejects(agency.inviteMember("studio", {
    role: "editor", email: "person@example.test", access: { projects: [], sites: ["blog"] }
  }), /Unsupported/);
  assert.deepEqual(requests, ["/cms/agency/workspaces/studio/invitations/scoped"]);
});
