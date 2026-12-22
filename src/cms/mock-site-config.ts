import { AgencyError, conflict, forbidden, invalid, isAgencyAdmin, requireEmail, type Command } from "@three-acts/authoring/agency";
import { mockSetting } from "./mock-faults";
import { findSite, managedWorkspace } from "./mock-sites";
import { EMAIL_KEY, type ShopPricing, type SiteConfig, type SiteConfigPatch, type SiteEmail } from "./site-config";

/**
 * Mock-only switch (sessionStorage), one or both separated by a comma:
 * `environment` shows settings that come from the API's environment;
 * `no-encryption` turns off saving keys.
 */
export const MOCK_CONFIG_KEY = "three-acts:mock-config";

const mockConfig = (name: "environment" | "no-encryption") => mockSetting(MOCK_CONFIG_KEY).split(",").includes(name);

/** Like the API, the mock never gives a key back. It doesn't even keep it. */
export type SavedConfig = {
  version: number;
  shop?: ShopPricing;
  email?: SiteEmail;
  secrets: Record<string, { updatedAt: string }>;
};

const environment = {
  shop: {
    currency: "ZAR", vatRate: 0.15, pricesIncludeVat: true,
    shipping: { domesticCountry: "ZA", delivery: true, domestic: 80, international: 450, freeOverInclVat: 1000, collection: 0 }
  } satisfies ShopPricing,
  email: { from: "Three Acts Studio <hello@studio.example>" }
};

function view(config: SavedConfig | undefined, agencyAdmin: boolean): SiteConfig {
  const inherited = mockConfig("environment") ? environment : undefined;
  const source = (stored: unknown, other: unknown) => stored ? "stored" : other ? "environment" : "none";
  const shop = { version: config?.version ?? 0, shop: config?.shop ?? inherited?.shop ?? null };
  const shopSource = source(config?.shop, inherited);
  if (!agencyAdmin) return { ...shop, source: { shop: shopSource } };
  return {
    ...shop,
    email: config?.email ?? environment.email,
    secrets: Object.fromEntries(Object.entries(config?.secrets ?? {}).map(([name, { updatedAt }]) => [name, { set: true as const, updatedAt }])),
    source: {
      shop: shopSource,
      email: source(config?.email, true),
      credentials: { [EMAIL_KEY]: source(config?.secrets[EMAIL_KEY], true) }
    },
    encryption: !mockConfig("no-encryption")
  };
}

export const readSiteConfig: Command<{ key: string; siteSlug: string }, SiteConfig> = (doc, context, { key, siteSlug }) => {
  const site = findSite(managedWorkspace(doc, context.actorId, key), siteSlug);
  return structuredClone(view(site.config, isAgencyAdmin(doc, context.actorId)));
};

function checkShop({ currency, shipping, vatRate }: ShopPricing) {
  const money = [shipping.domestic, shipping.international, shipping.freeOverInclVat ?? 0];
  if (!/^[A-Z]{3}$/.test(currency) || !/^[A-Z]{2}$/.test(shipping.domesticCountry) || !(vatRate >= 0 && vatRate <= 1) || shipping.freeOverInclVat === undefined || !money.every((amount) => amount >= 0)) {
    throw invalid("shop", "Complete the currency, VAT and delivery settings. Amounts use up to two decimal places.");
  }
}

export const updateSiteConfig: Command<{ key: string; siteSlug: string; patch: SiteConfigPatch }, SiteConfig> = (doc, context, { key, siteSlug, patch }) => {
  const site = findSite(managedWorkspace(doc, context.actorId, key), siteSlug);
  const agencyAdmin = isAgencyAdmin(doc, context.actorId);
  const { shop, email, secrets } = patch;
  if (!agencyAdmin && (email !== undefined || secrets)) {
    throw forbidden("Only the agency’s admins can change email and credentials.");
  }
  const current = view(site.config, true);
  if (patch.expectedVersion !== current.version) throw conflict("config_changed", "These settings changed since you opened them. Reload before saving.");
  if (secrets && !current.encryption) throw new AgencyError(503, "secrets_unconfigured", "Set SOURCE_SECRETS_KEY on the API before saving credentials.");

  const next: SavedConfig = { ...site.config, version: current.version + 1, secrets: { ...site.config?.secrets } };
  if (shop) checkShop(shop);
  if (shop !== undefined) next.shop = shop ?? undefined;
  if (email) next.email = { from: email.from, ...(email.replyTo ? { replyTo: requireEmail("email.replyTo", email.replyTo) } : {}) };
  else if (email === null) delete next.email;
  for (const [name, value] of Object.entries(secrets ?? {})) {
    if (value === null) delete next.secrets[name];
    else next.secrets[name] = { updatedAt: context.now };
  }
  if (next.email && site.config?.secrets[EMAIL_KEY] && !next.secrets[EMAIL_KEY]) {
    throw conflict("email_sender_active", "Clear this site’s email sender before removing its key, or save a new key. Otherwise its email would go out through the agency’s account.");
  }
  site.config = next;
  return structuredClone(view(next, agencyAdmin));
};
