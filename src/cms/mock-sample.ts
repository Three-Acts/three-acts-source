import type { AgencyDocument } from "@three-acts/authoring/agency";
import { sampleAgency } from "@three-acts/authoring/agency/sample";
import type { MockWorkspace } from "./mock-sites";

const DAY_MS = 86_400_000;

/** Cedar House's archived sites: name, address, days since it was archived, and who archived it. */
const ARCHIVED: [name: string, slug: string, days: number, personId: string][] = [
  ["Winter market", "winter-market", 14, "person-cameron"],
  ["Supper club", "supper-club", 33, "person-hannah"],
  ["Autumn launch", "autumn", 49, "person-cameron"],
  ["Gift cards", "gifts", 69, "person-ama"],
  ["Summer festival", "festival", 106, "person-hannah"],
  ["Wedding venue", "weddings", 123, "person-cameron"],
  ["Cooking classes", "classes", 145, "person-ama"],
  ["Press room", "press", 193, "person-cameron"],
  ["Spring launch", "spring", 230, "person-hannah"],
  ["Wholesale", "wholesale", 280, "person-cameron"],
  ["Old website", "old", 347, "person-ama"]
];

/**
 * The package's sample agency, with the states it predates: archived sites, a
 * paused setup (Northline Goods, Wholesale) and capabilities in use, on the
 * platform defaults (Cedar House, Main website) and on a site's own choice
 * (Goodlight Market, and Fieldwork Studio's Journal, which can't go back to
 * the defaults).
 */
export function mockSample(now = Date.now()): AgencyDocument {
  const doc = sampleAgency(new Date(now));
  const workspace = (key: string): MockWorkspace => doc.workspaces.find((entry) => entry.key === key)!;
  const site = (key: string, slug: string) => workspace(key).sites.find((entry) => entry.slug === slug)!;
  const ago = (days: number) => new Date(now - days * DAY_MS).toISOString();

  const cedar = workspace("cedar-house");
  cedar.archivedSites = ARCHIVED.map(([name, slug, days, archivedBy]) => ({
    site: { slug, name, siteUrl: `https://${slug}.cedarhouse.example`, createdAt: ago(days + 200) },
    archivedAt: ago(days),
    archivedBy
  }));
  cedar.retiredSiteSlugs.push(...ARCHIVED.map(([, slug]) => slug));

  site("cedar-house", "main").inUse = { forms: 4 };
  Object.assign(site("goodlight-market", "main"), { features: ["commerce", "forms"], inUse: { forms: 4 } });
  Object.assign(site("fieldwork-studio", "journal"), { features: ["forms", "analytics"], inUse: { forms: 2, analytics: 1 } });
  site("northline-goods", "wholesale").hosting = {
    state: "failed", step: "production", visibility: "private",
    problem: { provider: "github", message: "GitHub refused the connection." }
  };
  return doc;
}
