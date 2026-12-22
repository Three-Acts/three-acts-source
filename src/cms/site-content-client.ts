import type { SchemaCollection, SchemaRemoval, SiteSchema } from "./site-schema";
import type { SiteFormSettings, SiteFormsPatch, SiteUsage } from "./site-forms";

/**
 * What a site's administrators set up without code: its collections, its
 * forms and who hears about them, and how much of its allowance is used.
 * Writes carry the version they started from, so nobody overwrites a
 * change they haven't seen.
 */
export interface SiteContentClient {
  schema(key: string, siteSlug: string): Promise<SiteSchema>;
  updateSchema(key: string, siteSlug: string, expectedVersion: number, collections: SchemaCollection[]): Promise<SiteSchema>;
  /** Refused while any item uses the field or collection. */
  removeFromSchema(key: string, siteSlug: string, removal: SchemaRemoval): Promise<SiteSchema>;
  forms(key: string, siteSlug: string): Promise<SiteFormSettings>;
  updateForms(key: string, siteSlug: string, patch: SiteFormsPatch): Promise<SiteFormSettings>;
  /** Shared sites only. A site with its own database answers `feature_disabled`. */
  usage(key: string, siteSlug: string): Promise<SiteUsage>;
}

type Call = <T>(method: string, path: string, body?: unknown) => Promise<T>;

export function createSiteContentClient(call: Call): SiteContentClient {
  const path = (key: string, siteSlug: string, rest: string) => `workspaces/${encodeURIComponent(key)}/sites/${encodeURIComponent(siteSlug)}/${rest}`;
  return {
    schema: (key, siteSlug) => call("GET", path(key, siteSlug, "schema")),
    updateSchema: (key, siteSlug, expectedVersion, collections) => call("PATCH", path(key, siteSlug, "schema"), { expectedVersion, collections }),
    removeFromSchema: (key, siteSlug, removal) => call("POST", path(key, siteSlug, "schema/remove"), { ...removal, confirm: true }),
    forms: (key, siteSlug) => call("GET", path(key, siteSlug, "forms")),
    updateForms: (key, siteSlug, patch) => call("PATCH", path(key, siteSlug, "forms"), patch),
    usage: (key, siteSlug) => call("GET", path(key, siteSlug, "usage"))
  };
}
