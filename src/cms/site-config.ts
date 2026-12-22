/**
 * A site's shop pricing, payments and email sender, as `/sites/:site/config`
 * returns them. The pinned authoring package predates these settings.
 */
export type ShopPricing = {
  currency: string;
  /** A fraction: 0.15 is 15%. */
  vatRate: number;
  pricesIncludeVat: boolean;
  shipping: {
    domesticCountry: string;
    defaultCountry?: string | null;
    delivery?: boolean;
    domestic: number;
    international: number;
    /** 0 makes delivery free on every order, and null on none. */
    freeOverInclVat: number | null;
    collection?: 0;
  };
};

export type PaymentMode = "test" | "live";
export type SitePayments = {
  provider: string;
  mode: PaymentMode;
  methods: string[];
  refunds?: boolean;
  paused?: boolean;
  pausedAt?: string;
};
export type SiteEmail = { from: string; replyTo?: string };
export type ConfigSource = "stored" | "environment" | "none";

export type PaymentProvider = {
  id: string;
  label: string;
  /** `sandbox-only` refuses live mode. */
  status?: string;
  credentials: { name: string; label: string }[];
  methods: { id: string; label: string }[];
  currencies: string[];
};

/** Payments that were open when a key was replaced in an emergency. */
export type AffectedPayments = {
  total: number;
  attempts: { attemptId: string; provider: string; reference: string | null; status: string; createdAt: string }[];
};

/** Workspace admins outside the agency only receive `version`, `shop` and `source.shop`. */
export type SiteConfig = {
  version: number;
  shop: ShopPricing | null;
  source: {
    shop: ConfigSource;
    payments?: ConfigSource;
    email?: ConfigSource;
    /** Where each key comes from. For `EMAIL_KEY`, `environment` is the agency's own account. */
    credentials?: Record<string, ConfigSource>;
  };
  payments?: SitePayments | null;
  email?: SiteEmail | null;
  /** Which keys are saved and when. The API never returns a value. */
  secrets?: Record<string, { set: true; updatedAt: string }>;
  providers?: PaymentProvider[];
  /** Off until the API can encrypt keys. */
  encryption?: boolean;
  affectedPayments?: AffectedPayments;
};

/**
 * Each section is replaced as a whole. `null` clears it. A provider's keys are
 * saved together the first time. With `confirmCompromised`, every key that
 * changes needs a new value.
 */
export type SiteConfigPatch = {
  expectedVersion: number;
  shop?: ShopPricing | null;
  payments?: SitePayments | null;
  email?: SiteEmail | null;
  secrets?: Record<string, string | null>;
  confirmCompromised?: true;
};

export const EMAIL_KEY = "RESEND_API_KEY";
/** Checkouts already in progress get this long to finish after a pause. */
export const PAUSE_SETTLES_MS = 60_000;
