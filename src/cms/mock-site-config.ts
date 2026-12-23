import { conflict, forbidden, invalid, isAgencyAdmin, requireEmail, type Command } from "@three-acts/authoring/agency";
import { mockSetting } from "./mock-faults";
import { findSite, managedWorkspace } from "./mock-sites";
import type { ShopPricing, SiteConfig, SiteConfigPatch, SiteEmail } from "./site-config";

/** Mock-only switch (sessionStorage): `environment` shows shop pricing that comes from the API's environment. */
const MOCK_CONFIG_KEY = "three-acts:mock-config";

export type SavedConfig = { version: number; shop?: ShopPricing; email?: SiteEmail };

const environment = {
  shop: {
    currency: "ZAR", vatRate: 0.15, pricesIncludeVat: true,
    shipping: { domesticCountry: "ZA", delivery: true, domestic: 80, international: 450, freeOverInclVat: 1000, collection: 0 }
  } satisfies ShopPricing,
  email: { from: "Three Acts Studio <hello@studio.example>" }
};

function view(config: SavedConfig | undefined, agencyAdmin: boolean): SiteConfig {
  const inherited = mockSetting(MOCK_CONFIG_KEY) === "environment" ? environment : undefined;
  const source = (stored: unknown, other: unknown) => stored ? "stored" : other ? "environment" : "none";
  const shop = { version: config?.version ?? 0, shop: config?.shop ?? inherited?.shop ?? null };
  const shopSource = source(config?.shop, inherited);
  if (!agencyAdmin) return { ...shop, source: { shop: shopSource } };
  return {
    ...shop,
    email: config?.email ?? environment.email,
    source: { shop: shopSource, email: source(config?.email, true) }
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
  const { shop, email } = patch;
  if (!agencyAdmin && email !== undefined) throw forbidden("Only the agency’s admins can change the email sender.");
  const current = view(site.config, true);
  if (patch.expectedVersion !== current.version) throw conflict("config_changed", "These settings changed since you opened them. Reload before saving.");

  const next: SavedConfig = { ...site.config, version: current.version + 1 };
  if (shop) checkShop(shop);
  if (shop !== undefined) next.shop = shop ?? undefined;
  if (email) next.email = { from: email.from, ...(email.replyTo ? { replyTo: requireEmail("email.replyTo", email.replyTo) } : {}) };
  else if (email === null) delete next.email;
  site.config = next;
  return structuredClone(view(next, agencyAdmin));
};
