import { parseSiteFeatures, SITE_FEATURES, type SiteFeature } from "@three-acts/sdk";
import type { SiteFeatureSettings, SiteFeatureUse } from "../../cms/agency-client";

/** Which capabilities a person can switch, and why not, kept apart from the dialogs so it can be tested without rendering. */

/** `defaults` leaves the choice to the platform. `own` is kept meanwhile, so switching back loses nothing. */
export type CapabilityChoice = { defaults: boolean; own: readonly SiteFeature[] };

/** What the choice is made for. A new site has none of these yet. */
export type CapabilityContext = Partial<SiteFeatureSettings>;

export type CapabilityOption = {
  feature: SiteFeature;
  label: string;
  /** `undefined` when only the platform knows. */
  checked: boolean | undefined;
  locked: boolean;
  reason?: string;
};

const labels: Record<SiteFeature, string> = {
  auth: "Shopper accounts",
  commerce: "Storefront and checkout",
  forms: "Website forms",
  "order-history": "Shopper order history",
  analytics: "Website analytics"
};

const users: Record<Exclude<keyof SiteFeatureUse, "analytics">, [one: string, many: string]> = {
  auth: ["customer", "customers"],
  commerce: ["product", "products"],
  forms: ["form", "forms"]
};

/** On now and in use, so switching it off would take something away. */
function usage(feature: SiteFeature, { features, inUse }: CapabilityContext): string | undefined {
  if (feature === "order-history" || !features?.includes(feature)) return undefined;
  const count = inUse?.[feature];
  if (!count) return undefined;
  if (feature === "analytics") return "Set up in site settings";
  const [one, many] = users[feature];
  return `In use by ${count} ${count === 1 ? one : many}`;
}

export function savedChoice({ features, override }: SiteFeatureSettings): CapabilityChoice {
  return { defaults: override === null, own: override ?? features };
}

/** What a save sends: `null` for the platform defaults. */
export function chosenFeatures({ defaults, own }: CapabilityChoice): readonly SiteFeature[] | null {
  return defaults ? null : own;
}

export function sameChoice(left: CapabilityChoice, right: CapabilityChoice): boolean {
  if (left.defaults || right.defaults) return left.defaults === right.defaults;
  return left.own.length === right.own.length && left.own.every((feature) => right.own.includes(feature));
}

/** Accounts take their order history with them. The shared parser adds what a choice implies, like the API. */
export function switchCapability(own: readonly SiteFeature[], feature: SiteFeature, on: boolean): SiteFeature[] {
  if (on) return parseSiteFeatures([...own, feature]);
  return parseSiteFeatures(own.filter((item) => item !== feature && !(feature === "auth" && item === "order-history")));
}

function ownOption(feature: SiteFeature, own: readonly SiteFeature[], context: CapabilityContext): Omit<CapabilityOption, "feature" | "label"> {
  const checked = own.includes(feature);
  if (context.available && !context.available.includes(feature)) return { checked: false, locked: true, reason: "Not available on this site" };
  const inUse = usage(feature, context);
  if (inUse) return { checked, locked: true, reason: inUse };
  if (feature !== "order-history") return { checked, locked: false };
  if (!own.includes("auth")) return { checked, locked: true, reason: "Needs shopper accounts" };
  if (own.includes("commerce")) return { checked, locked: true, reason: "Comes with accounts and checkout" };
  return { checked, locked: false };
}

/** Every capability in order. Only agency admins see the ones a site can't have, because only they can do something about it. */
export function capabilityOptions({ defaults, own }: CapabilityChoice, context: CapabilityContext, agencyAdmin: boolean): CapabilityOption[] {
  const inherited = context.defaults ?? (context.override === null ? context.features : undefined);
  return SITE_FEATURES.filter((feature) => agencyAdmin || !context.available || context.available.includes(feature)).map((feature) => ({
    feature,
    label: labels[feature],
    ...(defaults ? { checked: inherited?.includes(feature), locked: true } : ownOption(feature, own, context))
  }));
}

/** Why the platform defaults can't be used. An API that doesn't say what they are leaves it unsure, so nothing in use is put at risk. */
export function defaultsLock(context: CapabilityContext): string | undefined {
  if (context.override === null) return undefined;
  const lost = SITE_FEATURES.filter((feature) => usage(feature, context) && !context.defaults?.includes(feature));
  if (!lost.length) return undefined;
  const what = lost.length === 1 ? labels[lost[0]].toLowerCase() : "capabilities in use";
  return `${context.defaults ? "Would" : "Could"} turn off ${what}`;
}
