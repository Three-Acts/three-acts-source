import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ApiRequestError, createApiClient, SITE_FEATURES } from "@three-acts/sdk";
import { createRestAgencyClient, loadSiteCapabilities } from "../src/cms/agency-client.ts";
import { createMockAgencyClient, resetMockAgency } from "../src/cms/mock-agency.ts";
import { MOCK_SHARED_KEY } from "../src/cms/mock-sites.ts";
import { isSetupRequest } from "../src/lib/setup-requests.ts";

const scope = ["cedar-house", "shop"] as const;
const shop = ["auth", "commerce", "forms", "order-history", "analytics"];
const settings = new Map<string, string>();
Object.defineProperty(globalThis, "window", {
  configurable: true, value: { setTimeout, sessionStorage: { getItem: (key: string) => settings.get(key) ?? null, setItem() {}, removeItem() {} } }
});
afterEach(() => { settings.clear(); resetMockAgency(); });

/** An API that answers /features with `features` and /usage with `usage`. */
function api(features: object, usage: () => Response) {
  const paths: string[] = [];
  const agency = createRestAgencyClient(createApiClient({ fetch: async (input) => {
    const path = String(input).split("/").at(-1)!;
    paths.push(path);
    return path === "usage" ? usage() : Response.json({ ok: true, data: { features: ["forms"], override: null, ...features } });
  } }).apiFetch);
  return { agency, paths };
}
const shared = () => Response.json({ ok: true, data: { records: 1 } });
const dedicated = () => Response.json({ ok: false, error: { code: "feature_disabled", message: "No limits." } }, { status: 404 });
const down = () => Response.json({ ok: false, error: { code: "unavailable", message: "Down." } }, { status: 503 });

test("a shared site offers accounts and checkout when the API says they’re available", async () => {
  const { agency, paths } = api({ available: [...shop, "bookings"] }, shared);
  assert.deepEqual((await loadSiteCapabilities(agency, ...scope)).available, SITE_FEATURES.filter((feature) => shop.includes(feature)));
  assert.deepEqual(paths, ["features"], "the hosting check is only for older APIs");
  assert.deepEqual((await loadSiteCapabilities(api({ available: [] }, dedicated).agency, ...scope)).available, []);
});

test("an older API falls back to where the site is hosted, and offers nothing when that can’t be checked", async () => {
  assert.deepEqual((await loadSiteCapabilities(api({}, shared).agency, ...scope)).available, ["forms", "analytics"]);
  assert.deepEqual((await loadSiteCapabilities(api({}, dedicated).agency, ...scope)).available, [...SITE_FEATURES]);
  await assert.rejects(loadSiteCapabilities(api({}, down).agency, ...scope), (error) => error instanceof ApiRequestError && error.status === 503);
  await assert.rejects(loadSiteCapabilities(api({ available: "all" }, shared).agency, ...scope), (error) => error instanceof ApiRequestError && error.kind === "unreadable");
});

test("the mock has shared sites with and without shops", async () => {
  const agency = createMockAgencyClient(() => "person-cameron");
  settings.set(MOCK_SHARED_KEY, "on");
  assert.deepEqual((await loadSiteCapabilities(agency, ...scope)).available, ["forms", "analytics"]);
  await assert.rejects(agency.updateSiteFeatures(...scope, ["commerce"]), (error) => error instanceof ApiRequestError && error.status === 422);
  settings.set(MOCK_SHARED_KEY, "shop");
  assert.equal(await agency.sharedSite(...scope), true);
  assert.deepEqual((await loadSiteCapabilities(agency, ...scope)).available, [...SITE_FEATURES]);
  assert.deepEqual((await agency.updateSiteFeatures(...scope, ["auth", "commerce"])).override, ["auth", "commerce", "order-history"]);
  assert.equal((await agency.siteConfig(...scope)).source.shop, "none");
});

test("turning on capabilities gets the time an install needs", () => {
  const site = "/cms/agency/workspaces/cedar/sites/shop";
  assert.equal(isSetupRequest(`${site}/features`, "PATCH"), true);
  assert.equal(isSetupRequest(`${site}/duplicate`, "POST"), true);
  assert.equal(isSetupRequest("/cms/agency/workspaces/cedar/sites", "POST"), true);
  assert.equal(isSetupRequest(`${site}/features`), false);
  assert.equal(isSetupRequest(`${site}/config`, "PATCH"), false);
});
