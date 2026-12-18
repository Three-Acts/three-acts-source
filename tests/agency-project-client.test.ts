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

test("Source preserves the workspace response from a pre-project API", async () => {
  const legacy = { key: "cedar-house", name: "Cedar House", sites: [{ slug: "main", name: "Main" }] };
  const fetch: ApiFetch = async <T>(path: `/${string}`): Promise<T> =>
    (path.endsWith("/workspaces") ? [legacy] : legacy) as T;
  const agency = createRestAgencyClient(fetch);

  assert.deepEqual(await agency.workspaces(), [legacy]);
  assert.equal(await agency.workspace("cedar-house"), legacy);
});
