import type { ShopPricing } from "@three-acts/authoring/commerce";

export type { ShopPricing };

export type SiteEmail = { from: string; replyTo?: string };
type ConfigSource = "stored" | "environment" | "none";

/** Workspace admins outside the agency only receive `version`, `shop` and `source.shop`. */
export type SiteConfig = {
  version: number;
  shop: ShopPricing | null;
  source: { shop: ConfigSource; email?: ConfigSource };
  email?: SiteEmail | null;
};

/** Each section is replaced as a whole. `null` clears it. */
export type SiteConfigPatch = {
  expectedVersion: number;
  shop?: ShopPricing | null;
  email?: SiteEmail | null;
};
