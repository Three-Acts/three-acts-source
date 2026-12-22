import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiRequestError } from "@three-acts/sdk";
import { createMockAgencyClient, resetMockAgency } from "../src/cms/mock-agency.ts";

test("Source's mock exposes the same project identities and permission errors as the agency service", async (context) => {
  context.after(() => resetMockAgency());
  const admin = createMockAgencyClient(() => "person-hannah");
  const editor = createMockAgencyClient(() => "person-daniel");
  const key = "cedar-house";

  const initial = await admin.workspace(key);
  assert.deepEqual(initial.projects.find((project) => project.key === "shop"), {
    key: "shop", name: "Shop", legacy: true
  });

  await assert.rejects(editor.createProject(key, { name: "Retail", slug: "retail" }),
    (error) => error instanceof ApiRequestError && error.status === 403);
  const created = await admin.createProject(key, { name: "Retail", slug: "retail" });
  assert.deepEqual(created.projects.find((project) => project.key === "retail"), {
    key: "retail", name: "Retail", legacy: false
  });

  const withSite = await admin.createSite(key, { name: "Outlet", slug: "outlet", projectKey: "retail" });
  assert.equal(withSite.sites.find(({ slug }) => slug === "outlet")?.projectKey, "retail");
  await assert.rejects(editor.moveSite(key, "journal", "retail"), (error) => error instanceof ApiRequestError && error.status === 403);
  await assert.rejects(admin.moveSite(key, "journal", "unknown"), (error) => error instanceof ApiRequestError && error.status === 422);
  const grouped = await admin.moveSite(key, "journal", "retail");
  assert.equal(grouped.sites.find(site => site.slug === "journal")?.projectKey, "retail");
  assert.ok(!grouped.projects.some(project => project.key === "journal"));
  const restored = await admin.moveSite(key, "journal", null);
  assert.deepEqual(restored.sites.find(site => site.slug === "journal"), initial.sites.find(site => site.slug === "journal"));
  const renamed = await admin.renameProject(key, "shop", { name: "Online shop" });
  assert.deepEqual(renamed.projects.find((project) => project.key === "shop"), {
    key: "shop", name: "Online shop", legacy: false
  });
  assert.deepEqual(renamed.sites.find(({ slug }) => slug === "shop"), initial.sites.find(({ slug }) => slug === "shop"));
});

test("deleting a project leaves the sites in the workspace, including a project named after a site", async (context) => {
  context.after(() => resetMockAgency());
  const admin = createMockAgencyClient(() => "person-hannah");
  const editor = createMockAgencyClient(() => "person-daniel");
  const key = "cedar-house";
  const initial = await admin.workspace(key);
  await admin.renameProject(key, "shop", { name: "Online shop" });
  await admin.moveSite(key, "journal", "shop");
  await assert.rejects(editor.deleteProject(key, "shop"), error => error instanceof ApiRequestError && error.status === 403);
  const restored = await admin.deleteProject(key, "shop");
  assert.deepEqual(restored, initial);
  await assert.rejects(admin.deleteProject(key, "shop"), error => error instanceof ApiRequestError && error.status === 404);
  await admin.createProject(key, { name: "Empty", slug: "empty" });
  assert.deepEqual(await admin.deleteProject(key, "empty"), initial);
});
