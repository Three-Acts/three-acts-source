import { AgencyError, conflict, forbidden, invalid, isAgencyAdmin, requireEmail, type Command } from "@three-acts/authoring/agency";
import { mockSetting } from "./mock-faults";
import { findSite, managedWorkspace, openPayments, requireSettledPayments } from "./mock-sites";
import {
  EMAIL_KEY,
  type PaymentMode, type PaymentProvider, type ShopPricing, type SiteConfig, type SiteConfigPatch, type SiteEmail, type SitePayments
} from "./site-config";

/**
 * Mock-only switch (sessionStorage), one or both separated by a comma:
 * `environment` shows settings that come from the API's environment;
 * `no-encryption` turns off saving keys.
 */
export const MOCK_CONFIG_KEY = "three-acts:mock-config";

const mockConfig = (name: "environment" | "no-encryption") => mockSetting(MOCK_CONFIG_KEY).split(",").includes(name);

/** Like the API, the mock never gives a key back. It doesn't even keep it, only which mode it was for. */
export type SavedConfig = {
  version: number;
  shop?: ShopPricing;
  payments?: SitePayments;
  email?: SiteEmail;
  secrets: Record<string, { updatedAt: string; mode?: PaymentMode }>;
};

const providers: PaymentProvider[] = [{
  id: "stripe",
  label: "Stripe",
  credentials: [{ name: "STRIPE_SECRET_KEY", label: "Secret key" }, { name: "STRIPE_WEBHOOK_SECRET", label: "Webhook signing secret" }],
  methods: [{ id: "card", label: "Card" }],
  currencies: ["USD", "EUR", "GBP", "ZAR"]
}];

const paymentKeys = providers[0].credentials.map(({ name }) => name);
/** One provider's keys belong to one account, so once any is saved none comes from the environment. */
const storesKeys = (config: Pick<SavedConfig, "secrets"> | undefined) => paymentKeys.some((name) => config?.secrets[name]);

const environment = {
  shop: {
    currency: "ZAR", vatRate: 0.15, pricesIncludeVat: true,
    shipping: { domesticCountry: "ZA", delivery: true, domestic: 80, international: 450, freeOverInclVat: 1000, collection: 0 }
  } satisfies ShopPricing,
  payments: { provider: "stripe", mode: "live", methods: ["card"], refunds: true } satisfies SitePayments,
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
    payments: config?.payments ?? inherited?.payments ?? null,
    email: config?.email ?? environment.email,
    secrets: Object.fromEntries(Object.entries(config?.secrets ?? {}).map(([name, { updatedAt }]) => [name, { set: true as const, updatedAt }])),
    source: {
      shop: shopSource,
      payments: source(config?.payments, inherited),
      email: source(config?.email, true),
      credentials: Object.fromEntries([
        ...paymentKeys.map((name) => [name, source(config?.secrets[name], inherited && !storesKeys(config))]),
        [EMAIL_KEY, source(config?.secrets[EMAIL_KEY], true)]
      ])
    },
    providers,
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

/** A key only works in its own mode, and Stripe says which in the key itself. */
function keyMode(name: string, value: string): PaymentMode | undefined {
  if (name === EMAIL_KEY) return undefined;
  if (!value || /\s/.test(value)) throw invalid(`secrets.${name}`, "Paste the credential as a single value without spaces.");
  if (name === "STRIPE_WEBHOOK_SECRET") {
    if (!value.startsWith("whsec_")) throw invalid("secrets", "These don’t look like Stripe credentials. Check each one.");
    return undefined;
  }
  if (!/^[rs]k_(test|live)_/.test(value)) throw invalid("secrets", "These don’t look like Stripe credentials. Check each one.");
  return value.includes("_live_") ? "live" : "test";
}

export const updateSiteConfig: Command<{ key: string; siteSlug: string; patch: SiteConfigPatch }, SiteConfig> = (doc, context, { key, siteSlug, patch }) => {
  const site = findSite(managedWorkspace(doc, context.actorId, key), siteSlug);
  const agencyAdmin = isAgencyAdmin(doc, context.actorId);
  const { shop, payments, email, secrets, confirmCompromised } = patch;
  if (!agencyAdmin && (payments !== undefined || email !== undefined || secrets || confirmCompromised)) {
    throw forbidden("Only the agency’s admins can change payments, email and credentials.");
  }
  const current = view(site.config, true);
  if (patch.expectedVersion !== current.version) throw conflict("config_changed", "These settings changed since you opened them. Reload before saving.");
  if (secrets && !current.encryption) throw new AgencyError(503, "secrets_unconfigured", "Set SOURCE_SECRETS_KEY on the API before saving credentials.");

  const next: SavedConfig = { ...site.config, version: current.version + 1, secrets: { ...site.config?.secrets } };
  if (shop) checkShop(shop);
  if (shop !== undefined) next.shop = shop ?? undefined;
  if (email) next.email = { from: email.from, ...(email.replyTo ? { replyTo: requireEmail("email.replyTo", email.replyTo) } : {}) };
  else if (email === null) delete next.email;
  if (payments === null) delete next.payments;
  else if (payments) {
    if (!payments.methods.length) throw invalid("payments.methods", "Choose at least one payment method that this provider offers.");
    // Leaving `paused` out keeps it. The pause always starts at the server's time.
    const { provider, mode, methods, refunds, paused = site.config?.payments?.paused } = payments;
    next.payments = {
      provider, mode, methods, ...(refunds ? { refunds } : {}),
      ...(paused ? { paused, pausedAt: site.config?.payments?.pausedAt ?? context.now } : {})
    };
  }
  for (const [name, value] of Object.entries(secrets ?? {})) {
    if (value === null) delete next.secrets[name];
    else next.secrets[name] = { updatedAt: context.now, mode: keyMode(name, value) };
  }
  // The keys in use now that this edit replaces, removes or stops reading from the environment.
  const inUse = paymentKeys.filter((name) => current.source.credentials?.[name] !== "none");
  const fromEnvironment = inUse.length > 0 && !storesKeys(site.config);
  const changedKeys = inUse.filter((name) => (secrets && name in secrets) || (fromEnvironment && storesKeys(next)));
  const switches = Boolean(current.payments && payments !== undefined &&
    (payments?.provider !== current.payments.provider || payments.mode !== current.payments.mode));
  if (confirmCompromised && (switches || !changedKeys.every((name) => secrets?.[name]))) {
    throw invalid("confirmCompromised", "An emergency replacement can only change credentials. Keep the provider and mode, and supply a new value for each one.");
  }
  if (secrets) {
    const saved = paymentKeys.filter((name) => next.secrets[name]).length;
    if (saved && saved < paymentKeys.length) {
      throw invalid("secrets", "Save every Stripe credential together. Any credential left out would be missing at checkout.");
    }
    if (!saved && storesKeys(site.config) && mockConfig("environment")) {
      throw conflict("credentials_in_environment", "Remove this site’s Stripe credentials from the API environment first. Otherwise payments would switch to that account.");
    }
    if (next.email && site.config?.secrets[EMAIL_KEY] && !next.secrets[EMAIL_KEY]) {
      throw conflict("email_sender_active", "Clear this site’s email sender before removing its key, or save a new key. Otherwise its email would go out through the agency’s account.");
    }
  }
  const mode = next.secrets.STRIPE_SECRET_KEY?.mode;
  if ((payments || secrets) && next.payments && mode && mode !== next.payments.mode) {
    throw invalid("secrets", mode === "live"
      ? "These are live credentials. Use the provider’s test credentials in test mode."
      : "These are test credentials. Use the provider’s live credentials in live mode.");
  }
  if (current.payments && !confirmCompromised && (switches || changedKeys.length)) requireSettledPayments(current.payments, context.now);
  site.config = next;
  return { ...structuredClone(view(next, agencyAdmin)), ...(confirmCompromised ? { affectedPayments: openPayments() } : {}) };
};
