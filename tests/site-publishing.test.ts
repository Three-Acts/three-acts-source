import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { SiteDomain, SitePublishing } from "@three-acts/authoring/cms";
import { areaFromHash, areaHash, settingsSectionFromHash } from "../src/components/site/site-areas.ts";
import { domainNote, lastPublishText, publishToast, shortDate, siteHost } from "../src/lib/publishing-copy.ts";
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

const info = (domains: SiteDomain[], stagingUrl: string | null = "https://site.vercel.app"): SitePublishing => ({
  connected: true,
  rebuild: true,
  stagingUrl,
  status: "live",
  lastPublish: null,
  domains
});

describe("publish toasts", () => {
  it("counts items in the words of each phase", () => {
    assert.equal(publishToast({ kind: "publishing", count: 1 }).title, "Publishing 1 item…");
    assert.equal(publishToast({ kind: "building", count: 6 }).description, "6 items are published. Visitors see them once the rebuild finishes.");
    assert.equal(publishToast({ kind: "building", count: 1 }).description, "1 item is published. Visitors see them once the rebuild finishes.");
  });

  it("names the primary domain only when there is one", () => {
    assert.equal(publishToast({ kind: "updated", count: 6, primary: "example.com" }).description, "6 items are live on example.com and staging.");
    assert.equal(publishToast({ kind: "updated", count: 6, primary: null }).description, "6 items are live on staging.");
  });

  it("keeps failures tinted and says what wasn't touched", () => {
    const refused = publishToast({ kind: "publish-refused", count: 2, reason: "A slug is already live on another item" });
    assert.equal(refused.title, "Couldn’t publish 2 items");
    assert.equal(refused.description, "A slug is already live on another item. Nothing was rebuilt.");
    assert.equal(refused.emphasis, "tinted");
    const failed = publishToast({ kind: "rebuild-failed", host: "example.com", liveSince: new Date().toISOString() });
    assert.match(String(failed.description), /^example\.com still serves the [A-Z][a-z]{2} \d{1,2} build\. Nothing was lost\.$/);
  });

  it("dates builds from another year with the year", () => {
    const now = new Date("2026-12-09T12:00:00");
    assert.equal(shortDate("2026-12-08T16:12:00", now), "Dec 8");
    assert.equal(shortDate("2025-12-08T16:12:00", now), "Dec 8, 2025");
  });

  it("names the primary domain, else the staging host", () => {
    assert.equal(siteHost(info([domain({ name: "www.example.com", redirectTo: "example.com" }), domain({ primary: true })])), "example.com");
    assert.equal(siteHost(info([])), "site.vercel.app");
    assert.equal(siteHost(null), "the site");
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
