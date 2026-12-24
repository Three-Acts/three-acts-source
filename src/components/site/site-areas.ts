import type { CmsCollection, CmsCollectionSummary } from "../../cms/types";
import { hasPublishWorkflow } from "../../lib/records";
import type { CollectionGroup } from "../workspace/collection-sidebar";
import type { SiteRailItem } from "./site-rail";

/** The areas of a site, one per rail item. */
export type SiteArea = "cms" | "pages" | "assets" | "forms" | "ecommerce" | "people" | "settings";

export const SITE_AREAS: SiteRailItem<SiteArea>[] = [
  { id: "cms", label: "CMS", icon: "rail-database" },
  { id: "pages", label: "Pages", icon: "rail-file" },
  { id: "assets", label: "Assets", icon: "rail-image" },
  { id: "forms", label: "Forms", icon: "rail-mailbox" },
  { id: "ecommerce", label: "Ecommerce", icon: "rail-basket" },
  { id: "people", label: "People", icon: "rail-user" },
  { id: "settings", label: "Settings", icon: "rail-gear-six" }
];

/** Areas whose panel lists collections and whose main column is the record table. */
export type CollectionArea = "cms" | "ecommerce" | "forms";

export const isCollectionArea = (area: SiteArea): area is CollectionArea => area === "cms" || area === "ecommerce" || area === "forms";

/** Forms lists one collection, split by its `form` field in the panel. */
export const FORM_SUBMISSIONS_ID = "form-submissions";

/**
 * Ecommerce shows the shop collections as Sales and Catalogue, with shorter
 * names in the panel. The shop's customers and product reviews aren't in any
 * panel: people who buy are listed under People.
 */
const ECOMMERCE_GROUPS: Array<{ group: string; collections: Array<{ id: string; label?: string }> }> = [
  { group: "Sales", collections: [{ id: "orders" }, { id: "discount-codes", label: "Discounts" }] },
  { group: "Catalogue", collections: [{ id: "products" }, { id: "product-categories", label: "Categories" }] }
];
const ECOMMERCE_IDS = new Set(ECOMMERCE_GROUPS.flatMap(({ collections }) => collections.map(({ id }) => id)));
const OUTSIDE_PANELS = new Set(["customers", "product-reviews"]);

/** Which area a collection's records open in; null for collections no panel lists. */
export function collectionArea(collectionId: string): CollectionArea | null {
  if (ECOMMERCE_IDS.has(collectionId)) return "ecommerce";
  if (collectionId === FORM_SUBMISSIONS_ID) return "forms";
  if (OUTSIDE_PANELS.has(collectionId)) return null;
  return "cms";
}

type RecordDestination =
  | { area: CollectionArea }
  | { area: "settings" | "pages" | "assets"; entry: { recordId: string } | { redirectId: string } };

/** Assets and the publish review link into editors. A redirect ID belongs to the nested list, never the site singleton. */
export function recordDestination(collection: CmsCollection, recordId: string): RecordDestination | null {
  if (collection.settingsView === "media") return { area: "assets", entry: { recordId } };
  if (collection.settingsView === "redirects" && collection.mode === "data") {
    return { area: "settings", entry: { redirectId: recordId } };
  }
  if (!hasPublishWorkflow(collection)) return null;
  if (collection.settingsView === "pages") return { area: "pages", entry: { recordId } };
  if (collection.settingsView === "site") return { area: "settings", entry: { recordId } };
  const area = collectionArea(collection.id);
  return area && { area };
}

/** The panel's groups for a collection area, from the registry's groups (settings collections are already left out). */
export function areaGroups(area: CollectionArea, groups: CollectionGroup[]): CollectionGroup[] {
  if (area === "ecommerce") {
    const byId = new Map(groups.flatMap(({ collections }) => collections).map((collection) => [collection.id, collection]));
    return ECOMMERCE_GROUPS.map(({ group, collections }) => ({
      group,
      collections: collections.flatMap(({ id, label }): CmsCollectionSummary[] => {
        const collection = byId.get(id);
        return collection ? [label ? { ...collection, label } : collection] : [];
      })
    })).filter(({ collections }) => collections.length > 0);
  }
  return groups
    .map(({ group, collections }) => ({ group, collections: collections.filter(({ id }) => collectionArea(id) === area) }))
    .filter(({ collections }) => collections.length > 0);
}

/** The area a link asked for: `#pages`, `#settings/publishing`, and the dashboard's older `#site-settings` / `#page-settings`. */
export function areaFromHash(hash: string): SiteArea | null {
  const [requested] = hash.replace(/^#/, "").split("/");
  if (requested === "site-settings") return "settings";
  if (requested === "page-settings") return "pages";
  return SITE_AREAS.find(({ id }) => id === requested)?.id ?? null;
}

/** The sections of Settings, in the panel's order. */
export type SettingsSection = "general" | "publishing" | "analytics" | "redirects" | "shop" | "emails" | "history" | "members" | "activity" | "live";

export const SETTINGS_SECTIONS: Array<{ id: SettingsSection; label: string }> = [
  { id: "general", label: "General" },
  { id: "publishing", label: "Publishing" },
  { id: "analytics", label: "Analytics & SEO" },
  { id: "redirects", label: "Redirects" },
  { id: "shop", label: "Shop" },
  { id: "emails", label: "Emails" },
  { id: "members", label: "Website members" },
  { id: "live", label: "Live values" },
  { id: "activity", label: "Website activity" },
  { id: "history", label: "Published versions" }
];

/** The section in `#settings/<section>`; General otherwise. */
export function settingsSectionFromHash(hash: string): SettingsSection {
  const [area, section] = hash.replace(/^#/, "").split("/");
  if (area !== "settings") return "general";
  return SETTINGS_SECTIONS.find(({ id }) => id === section)?.id ?? "general";
}

/** The address for an area, keeping the part after the area (`/publishing`) when the area is already the one shown. */
export function areaHash(area: SiteArea, currentHash: string): string {
  if (area === "cms") return "";
  const [current, ...rest] = currentHash.replace(/^#/, "").split("/");
  return current === area && rest.length > 0 ? `#${area}/${rest.join("/")}` : `#${area}`;
}

/**
 * Whether a collection area has nothing to show. A site with only a shop or
 * forms still has a collection open, but it belongs to another area.
 */
export function isAreaEmpty(area: CollectionArea, activeId: string, groups: CollectionGroup[]): boolean {
  if (activeId && [area, null].includes(collectionArea(activeId))) return false;
  return landingCollection(area, groups) === undefined;
}

/** The collection a collection area opens on: the one last open there while it's still listed, else its first. */
export function landingCollection(area: CollectionArea, groups: CollectionGroup[], lastOpen?: string): string | undefined {
  const ids = areaGroups(area, groups).flatMap(({ collections }) => collections.map(({ id }) => id));
  return lastOpen && ids.includes(lastOpen) ? lastOpen : ids[0];
}
