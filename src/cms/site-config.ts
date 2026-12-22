/**
 * A site's shop pricing and email sender, as `/sites/:site/config` returns
 * them. The pinned authoring package predates these settings.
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

export type SiteEmail = { from: string; replyTo?: string };
export type ConfigSource = "stored" | "environment" | "none";

/** Workspace admins outside the agency only receive `version`, `shop` and `source.shop`. */
export type SiteConfig = {
  version: number;
  shop: ShopPricing | null;
  source: {
    shop: ConfigSource;
    email?: ConfigSource;
    /** Where each key comes from. For `EMAIL_KEY`, `environment` is the agency's own account. */
    credentials?: Record<string, ConfigSource>;
  };
  email?: SiteEmail | null;
  /** Which keys are saved and when. The API never returns a value. */
  secrets?: Record<string, { set: true; updatedAt: string }>;
  /** Off until the API can encrypt keys. */
  encryption?: boolean;
};

/** Each section is replaced as a whole. `null` clears it. */
export type SiteConfigPatch = {
  expectedVersion: number;
  shop?: ShopPricing | null;
  email?: SiteEmail | null;
  secrets?: Record<string, string | null>;
};

export const EMAIL_KEY = "RESEND_API_KEY";
