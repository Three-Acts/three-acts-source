import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { SiteDomain } from "@three-acts/authoring/cms";
import { areaFromHash, areaHash, settingsSectionFromHash } from "../src/components/site/site-areas.ts";
import { domainNote, lastPublishText, publishToast, shortDate } from "../src/lib/publishing-copy.ts";
import { createMockPublishing } from "../src/cms/mock-publishing.ts";

// The mock models latency through window.setTimeout.
Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: { setTimeout: globalThis.setTimeout.bind(globalThis) }
});

const domain = (overrides: Partial<SiteDomain>): SiteDomain => ({
  name: "example.com",
  primary: false,
  redirectTo: null,
  status: "valid",
  records: [],
  addedAt: "2026-01-01T00:00:00.000Z",
  ...overrides
});

describe("publish toasts", () => {
  it("names only the destinations that finished", () => {
    assert.equal(publishToast({ kind: "success", count: 1, targets: ["staging"] }).description, "1 item is live on Staging.");
    assert.equal(publishToast({ kind: "success", count: 6, targets: ["production"] }).description, "6 items are live on Production.");
    assert.equal(publishToast({ kind: "success", count: 0, targets: ["staging", "production"] }).description, "Staging and Production are up to date.");
  });

  it("distinguishes partial success and an unconfirmed build", () => {
    const partial = publishToast({ kind: "failure", target: "production", completed: ["staging"], unconfirmed: false, reason: "The queue changed." });
    assert.equal(partial.title, "Couldn’t update Production");
    assert.equal(partial.description, "Staging updated. The queue changed.");
    assert.equal(partial.emphasis, "tinted");
    const stalled = publishToast({ kind: "failure", target: "staging", completed: [], unconfirmed: true, reason: "Check the site later." });
    assert.equal(stalled.title, "Couldn’t confirm Staging");
    assert.equal(stalled.tone, "warning");
  });

  it("dates builds from another year with the year", () => {
    const now = new Date("2026-12-09T12:00:00");
    assert.equal(shortDate("2026-12-08T16:12:00", now), "Dec 8");
    assert.equal(shortDate("2025-12-08T16:12:00", now), "Dec 8, 2025");
  });
});

describe("publishing settings copy", () => {
  it("says what each domain still needs", () => {
    assert.equal(domainNote(domain({ primary: true })), "Primary domain");
    assert.equal(domainNote(domain({ redirectTo: "example.com" })), "Redirects to example.com");
    assert.match(domainNote(domain({ status: "pending" })), /^Add the DNS record below/);
    assert.equal(domainNote(domain({ status: "invalid", primary: true })), "The DNS record doesn’t point to Vercel yet.");
  });

  it("describes the last publish", () => {
    assert.equal(lastPublishText(null), "Not published yet");
    assert.match(lastPublishText({ at: "2026-12-08T16:12:00", records: 1, pages: 2 }), /· 1 record, 2 pages$/);
  });
});

describe("settings sections in the address", () => {
  it("reads the section after the area", () => {
    assert.equal(areaFromHash("#settings/publishing"), "settings");
    assert.equal(settingsSectionFromHash("#settings/publishing"), "publishing");
    assert.equal(settingsSectionFromHash("#settings/unknown"), "general");
    assert.equal(settingsSectionFromHash("#pages/publishing"), "general");
  });

  it("keeps the section while the area stays, and drops it when the area changes", () => {
    assert.equal(areaHash("settings", "#settings/redirects"), "#settings/redirects");
    assert.equal(areaHash("pages", "#settings/redirects"), "#pages");
    assert.equal(areaHash("cms", "#settings/redirects"), "");
  });
});

describe("mock publishing", () => {
  it("adds a domain as waiting for DNS, with the record to add", async () => {
    const publishing = createMockPublishing(() => ({ records: 3, pages: 1 }));
    const next = await publishing.addDomain("https://Shop.ThreeActs.dev/path");
    const added = next.domains.find(({ name }) => name === "shop.threeacts.dev");
    assert.equal(added?.status, "pending");
    assert.deepEqual(added?.records.find(({ type }) => type === "CNAME"), { type: "CNAME", name: "shop", value: "cname.vercel-dns.com" });
    await assert.rejects(publishing.addDomain("threeacts.dev"), /already/);
  });

  it("only makes a working domain primary, and moves the redirects to it", async () => {
    const publishing = createMockPublishing(() => ({ records: 3, pages: 1 }));
    await publishing.addDomain("shop.threeacts.dev");
    await assert.rejects(publishing.domainAction("shop.threeacts.dev", "primary"), /doesn’t point to Vercel/);
    const next = await publishing.domainAction("www.threeacts.dev", "primary");
    const byName = new Map(next.domains.map((entry) => [entry.name, entry]));
    assert.equal(byName.get("www.threeacts.dev")?.primary, true);
    assert.equal(byName.get("threeacts.dev")?.redirectTo, "www.threeacts.dev");
  });

  it("stops redirects to a removed domain", async () => {
    const publishing = createMockPublishing(() => ({ records: 3, pages: 1 }));
    const next = await publishing.removeDomain("threeacts.dev");
    assert.deepEqual(next.domains.map(({ name, redirectTo, primary }) => ({ name, redirectTo, primary })), [{ name: "www.threeacts.dev", redirectTo: null, primary: true }]);
  });

  it("reports the last publish with the counts now live", async () => {
    const publishing = createMockPublishing(() => ({ records: 14, pages: 2 }));
    const { lastPublish, stagingUrl, status } = await publishing.get();
    assert.equal(stagingUrl, "https://three-acts-site.vercel.app");
    assert.equal(status, "live");
    assert.equal(lastPublish?.records, 14);
    assert.equal(lastPublish?.pages, 2);
  });
});

describe("publishing environments", () => {
  it("keeps branches independent and rejects stale or missing branch choices", async () => {
    const publishing = createMockPublishing(() => ({ records: 0, pages: 0 }));
    const initial = await publishing.get();
    const stage = initial.environments!.staging!;
    assert.ok((await publishing.branches("staging")).includes("feature/new-navigation"));
    await assert.rejects(publishing.setBranch("staging", "missing", stage.version), /existing GitHub/);
    const next = await publishing.setBranch("staging", "feature/new-navigation", stage.version);
    assert.equal(next.environments?.staging?.branch, "feature/new-navigation");
    assert.deepEqual(next.environments?.production, initial.environments?.production);
    await assert.rejects(publishing.setBranch("staging", "main", stage.version), /Refresh/);
  });

  it("keeps pending staging DNS isolated and falls back to the production project's managed domain", async () => {
    const publishing = createMockPublishing(() => ({ records: 0, pages: 0 }));
    const stage = await publishing.addDomain("preview.example.com", "staging");
    const added = stage.environments?.staging?.domains.find((entry) => entry.name === "preview.example.com");
    assert.equal(added?.records[0]?.type, "CNAME");
    assert.equal(added?.status, "pending");
    assert.equal(stage.destinations?.production, "https://threeacts.dev");
    await assert.rejects(publishing.domainAction("preview.example.com", "primary", "production"), /isn’t one/);
    await publishing.removeDomain("threeacts.dev", "production");
    const next = await publishing.removeDomain("www.threeacts.dev", "production");
    assert.equal(next.destinations?.production, "https://three-acts-production.vercel.app");
    assert.equal(next.destinations?.staging, stage.destinations?.staging);
    await assert.rejects(publishing.removeDomain("three-acts-production.vercel.app", "production"), /Vercel manages/);
  });
});
