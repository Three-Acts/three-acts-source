import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ApiRequestError } from "@three-acts/sdk";
import type { ApiFetch } from "@three-acts/sdk/auth";
import { createRestAgencyClient } from "../src/cms/agency-client.ts";
import { createMockAgencyClient, resetMockAgency } from "../src/cms/mock-agency.ts";
import { MOCK_OPEN_PAYMENTS_KEY } from "../src/cms/mock-sites.ts";
import type { SiteConfigPatch } from "../src/cms/site-config.ts";

const key = "cedar-house";
const site = "shop";
const owner = createMockAgencyClient(() => "person-cameron");
const clientAdmin = createMockAgencyClient(() => "person-hannah");
const email = { from: "Shop <shop@cedarhouse.example>" };
const refused = (status: number, code: string) => (error: unknown) =>
  error instanceof ApiRequestError && error.status === status && error.code === code;

const settings = new Map<string, string>();
Object.defineProperty(globalThis, "window", { configurable: true, value: {
  setTimeout: globalThis.setTimeout.bind(globalThis),
  sessionStorage: { getItem: (name: string) => settings.get(name) ?? null }
} });

async function save(patch: Omit<SiteConfigPatch, "expectedVersion">) {
  return owner.updateSiteConfig(key, site, { expectedVersion: (await owner.siteConfig(key, site)).version, ...patch });
}

afterEach(() => {
  settings.clear();
  resetMockAgency();
});

test("configuration reads and writes the agency route", async () => {
  const calls: unknown[] = [];
  const apiFetch = ((path: string, init?: RequestInit) => {
    calls.push([init?.method, path, init?.body ? JSON.parse(String(init.body)) : undefined]);
    return Promise.resolve({});
  }) as ApiFetch;
  const agency = createRestAgencyClient(apiFetch);
  await agency.siteConfig("cedar", "shop");
  await agency.updateSiteConfig("cedar", "shop", { expectedVersion: 2, email: null });
  const path = "/cms/agency/workspaces/cedar/sites/shop/config";
  assert.deepEqual(calls, [["GET", path, undefined], ["PATCH", path, { expectedVersion: 2, email: null }]]);
});

test("client admins see and save pricing only", async () => {
  assert.deepEqual(await clientAdmin.siteConfig(key, site), { version: 0, shop: null, source: { shop: "none" } });
  await assert.rejects(clientAdmin.updateSiteConfig(key, site, { expectedVersion: 0, email }), refused(403, "forbidden"));
});

test("someone else’s save asks for a reload", async () => {
  await save({ email });
  await assert.rejects(owner.updateSiteConfig(key, site, { expectedVersion: 0, email: null }), refused(409, "config_changed"));
});

test("a site can’t be archived while a payment is open", async () => {
  settings.set(MOCK_OPEN_PAYMENTS_KEY, "2");
  await assert.rejects(owner.archiveSite(key, site), refused(409, "payments_unsettled"));
  settings.clear();
  await owner.archiveSite(key, site);
});

test("a sender with its own key can’t move to the agency’s account", async () => {
  await save({ email, secrets: { RESEND_API_KEY: "re_sample" } });
  await assert.rejects(save({ secrets: { RESEND_API_KEY: null } }), refused(409, "email_sender_active"));
  await owner.duplicateSite(key, site, { name: "Outlet", slug: "outlet" });
  const copy = await owner.siteConfig(key, "outlet");
  assert.equal(copy.source.email, "environment");
  assert.deepEqual(copy.secrets, {});
  await save({ email: null, secrets: { RESEND_API_KEY: null } });
});
