import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { ApiRequestError } from "@three-acts/sdk";
import type { ApiFetch } from "@three-acts/sdk/auth";
import { createRestAgencyClient } from "../src/cms/agency-client.ts";
import { createMockAgencyClient, mockAgencyDocument, resetMockAgency } from "../src/cms/mock-agency.ts";
import { MOCK_CONFIG_KEY } from "../src/cms/mock-site-config.ts";
import { MOCK_OPEN_PAYMENTS_KEY } from "../src/cms/mock-sites.ts";
import type { SiteConfigPatch, SitePayments } from "../src/cms/site-config.ts";

const key = "cedar-house";
const site = "shop";
const owner = createMockAgencyClient(() => "person-cameron");
const clientAdmin = createMockAgencyClient(() => "person-hannah");
const payments: SitePayments = { provider: "stripe", mode: "test", methods: ["card"] };
const secrets = { STRIPE_SECRET_KEY: "sk_test_sample", STRIPE_WEBHOOK_SECRET: "whsec_sample" };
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
  mock.timers.reset();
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
  await assert.rejects(clientAdmin.updateSiteConfig(key, site, { expectedVersion: 0, payments }), refused(403, "forbidden"));
});

test("a provider’s keys are saved together, and no value is kept or returned", async () => {
  await assert.rejects(save({ payments, secrets: { STRIPE_SECRET_KEY: "sk_test_sample" } }), refused(422, "invalid"));
  const saved = await save({ payments, secrets });
  assert.deepEqual(saved.source.credentials, { STRIPE_SECRET_KEY: "stored", STRIPE_WEBHOOK_SECRET: "stored", RESEND_API_KEY: "environment" });
  for (const value of Object.values(secrets)) {
    assert.ok(!JSON.stringify([saved, mockAgencyDocument()]).includes(value));
  }
});

test("keys must match test or live mode", async () => {
  await assert.rejects(save({ payments: { ...payments, mode: "live" }, secrets }), refused(422, "invalid"));
});

test("someone else’s save asks for a reload", async () => {
  await save({ payments });
  await assert.rejects(owner.updateSiteConfig(key, site, { expectedVersion: 0, payments: null }), refused(409, "config_changed"));
});

test("changing a key in use, or archiving, needs a settled pause", async () => {
  mock.timers.enable({ apis: ["Date"], now: Date.now() });
  await save({ payments, secrets });
  const replace = () => save({ secrets: { STRIPE_SECRET_KEY: "sk_test_other" } });
  await assert.rejects(replace(), refused(409, "payments_active"));
  await assert.rejects(owner.archiveSite(key, site), refused(409, "payments_active"));
  await save({ payments: { ...payments, paused: true } });
  await assert.rejects(replace(), refused(409, "payments_pausing"));
  mock.timers.tick(60_000);
  settings.set(MOCK_OPEN_PAYMENTS_KEY, "2");
  await assert.rejects(replace(), refused(409, "payments_unsettled"));
  settings.clear();
  await replace();
  await owner.archiveSite(key, site);
});

test("an emergency replacement works at once, needs a value for each key and lists open payments", async () => {
  await save({ payments, secrets });
  settings.set(MOCK_OPEN_PAYMENTS_KEY, "2");
  await assert.rejects(save({ secrets: { STRIPE_SECRET_KEY: null }, confirmCompromised: true }), refused(422, "invalid"));
  const saved = await save({ secrets: { STRIPE_SECRET_KEY: "sk_test_other" }, confirmCompromised: true });
  assert.equal(saved.affectedPayments?.total, 2);
});

test("a site on environment keys replaces all of them, and can’t fall back while they remain", async () => {
  mock.timers.enable({ apis: ["Date"], now: Date.now() });
  settings.set(MOCK_CONFIG_KEY, "environment");
  const live = { STRIPE_SECRET_KEY: "sk_live_sample", STRIPE_WEBHOOK_SECRET: "whsec_sample" };
  const current = await owner.siteConfig(key, site);
  assert.equal(current.source.credentials?.STRIPE_SECRET_KEY, "environment");
  await assert.rejects(save({ secrets: { STRIPE_SECRET_KEY: "sk_live_sample" }, confirmCompromised: true }), refused(422, "invalid"));
  await save({ payments: { ...current.payments!, paused: true } });
  mock.timers.tick(60_000);
  await save({ secrets: live });
  await assert.rejects(save({ secrets: { STRIPE_SECRET_KEY: null, STRIPE_WEBHOOK_SECRET: null } }), refused(409, "credentials_in_environment"));
});

test("a sender with its own key can’t move to the agency’s account", async () => {
  const email = { from: "Shop <shop@cedarhouse.example>" };
  await save({ email, secrets: { RESEND_API_KEY: "re_sample" } });
  await assert.rejects(save({ secrets: { RESEND_API_KEY: null } }), refused(409, "email_sender_active"));
  await owner.duplicateSite(key, site, { name: "Outlet", slug: "outlet" });
  const copy = await owner.siteConfig(key, "outlet");
  assert.equal(copy.source.email, "environment");
  assert.deepEqual(copy.secrets, {});
  await save({ email: null, secrets: { RESEND_API_KEY: null } });
});
