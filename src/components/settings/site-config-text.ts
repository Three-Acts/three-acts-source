import type { ShopPricing, SiteEmail } from "../../cms/site-config";
import { fieldRefusal } from "../dashboard/dialog-errors";

/** The Shop and Emails pages as form values, with the wording around them, kept apart from the screens so they can be tested without rendering. */

export type ConfigErrors = Partial<Record<string, string>>;

/** A refusal that belongs under the field it names. */
export function configFieldErrors(error: unknown, fields: readonly string[]): ConfigErrors | undefined {
  const refusal = fieldRefusal(error);
  return refusal && fields.includes(refusal.field) ? { [refusal.field]: refusal.message } : undefined;
}

export const isConfigChanged = (error: unknown) => (error as { code?: unknown } | null)?.code === "config_changed";

// Shop -----------------------------------------------------------------------

export type ShopDraft = {
  currency: string;
  vat: string;
  pricesIncludeVat: boolean;
  country: string;
  delivery: boolean;
  domestic: string;
  international: string;
  freeOver: string;
};

/** What a shop charges until its first save, except the country, which nobody can guess. */
const NEW_SHOP: ShopDraft = { currency: "USD", vat: "0%", pricesIncludeVat: true, country: "", delivery: false, domestic: "", international: "", freeOver: "" };
const AMOUNTS = ["domestic", "international", "freeOver"] as const;

/** A number with up to two decimals. "79,50" is 79.50, and "1,000" a thousand. */
function decimal(text: string): number | undefined {
  const plain = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(text) ? text.replaceAll(",", "") : text.replace(/^(\d+),(\d{1,2})$/, "$1.$2");
  return /^\d{1,12}(\.\d{1,2})?$/.test(plain) ? Number(plain) : undefined;
}

const percentValue = (text: string) => decimal(text.replace(/\s/g, "").replace(/%$/, ""));

const money = (currency: string) => new Intl.NumberFormat("en", { style: "currency", currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** An amount typed with or without the currency's own symbol or code. */
function amountValue(text: string, currency: string): number | undefined {
  const symbol = money(currency).formatToParts(0).find(({ type }) => type === "currency")?.value ?? currency;
  let value = text.replace(/\s/g, "").toUpperCase();
  for (const mark of [currency, symbol.toUpperCase()]) {
    if (value.startsWith(mark)) value = value.slice(mark.length);
    else if (value.endsWith(mark)) value = value.slice(0, -mark.length);
  }
  return decimal(value);
}

/** Rates and amounts as they read once entered ("15%", "$5.00"). Text that isn't a number stays as typed. */
export function tidyShopDraft(draft: ShopDraft, typedIn = draft.currency): ShopDraft {
  const vat = percentValue(draft.vat);
  const amounts = AMOUNTS.map((key) => {
    const value = amountValue(draft[key], typedIn);
    return [key, value === undefined ? draft[key] : money(draft.currency).format(value)];
  });
  return { ...draft, ...Object.fromEntries(amounts), vat: vat === undefined ? draft.vat : `${vat}%` };
}

export function shopDraft(shop: ShopPricing | null): ShopDraft {
  if (!shop) return NEW_SHOP;
  const { shipping } = shop;
  const fees = Boolean(shipping.domestic || shipping.international);
  // The API charges a saved fee whether or not checkout asks for an address, so a fee always shows.
  const delivery = Boolean(shipping.delivery) || (fees && shipping.freeOverInclVat !== 0);
  // Zeros saved because delivery was off aren't fees anyone chose. Turning it on starts empty.
  const amount = (value: number | null) => value === null || (!delivery && !fees) ? "" : String(value);
  return tidyShopDraft({
    // Rounded to undo floating-point noise.
    currency: shop.currency, vat: String(Math.round(shop.vatRate * 1_000_000) / 10_000), pricesIncludeVat: shop.pricesIncludeVat,
    country: shipping.domesticCountry, delivery,
    domestic: amount(shipping.domestic), international: amount(shipping.international), freeOver: amount(shipping.freeOverInclVat)
  });
}

/** How an amount is written, and amounts hidden while delivery is off, don't count as a change. */
export function sameShopDraft(left: ShopDraft, right: ShopDraft): boolean {
  const shown = (draft: ShopDraft) => JSON.stringify(draft.delivery ? tidyShopDraft(draft) : { ...tidyShopDraft(draft), domestic: "", international: "", freeOver: "" });
  return shown(left) === shown(right);
}

export const VAT_PROBLEM = "Enter a number from 0 to 100.";
export const amountProblem = (currency: string) => `Enter an amount, like ${money(currency).format(5)}.`;

export function validateShop(draft: ShopDraft): ConfigErrors {
  const errors: ConfigErrors = {};
  if (!draft.country) errors.country = "Choose your country.";
  if (!((percentValue(draft.vat) ?? NaN) <= 100)) errors.vat = VAT_PROBLEM;
  for (const key of draft.delivery ? AMOUNTS : []) {
    if (key === "freeOver" && !draft.freeOver.trim()) continue;
    if (amountValue(draft[key], draft.currency) === undefined) errors[key] = amountProblem(draft.currency);
  }
  return errors;
}

/** The whole section, keeping settings this page doesn't show. Call after `validateShop` finds nothing. */
export function shopFromDraft(draft: ShopDraft, saved: ShopPricing | null): ShopPricing {
  // With delivery off the fees are hidden, so they're saved as zeros: the API would charge them.
  const fee = (text: string) => draft.delivery ? amountValue(text, draft.currency) ?? 0 : 0;
  return {
    currency: draft.currency,
    vatRate: Math.round((percentValue(draft.vat) ?? 0) * 100) / 10_000,
    pricesIncludeVat: draft.pricesIncludeVat,
    shipping: {
      ...saved?.shipping,
      domesticCountry: draft.country,
      delivery: draft.delivery,
      domestic: fee(draft.domestic),
      international: fee(draft.international),
      freeOverInclVat: draft.delivery && !draft.freeOver.trim() ? null : fee(draft.freeOver),
      collection: 0
    }
  };
}

const COMMON_CURRENCIES = ["ZAR", "USD", "EUR", "GBP", "AUD", "CAD", "NZD", "CHF", "AED", "BWP", "NAD", "KES", "NGN"];

/** The saved one is always there. */
export function currencyOptions(current: string) {
  const names = new Intl.DisplayNames("en", { type: "currency" });
  return [...new Set([...COMMON_CURRENCIES, current])].map((value) => ({ value, label: `${value} · ${names.of(value) ?? value}` }));
}

/** ISO 3166-1 codes. */
const COUNTRIES = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW";

export function countryOptions(current: string) {
  const names = new Intl.DisplayNames("en", { type: "region" });
  const codes = COUNTRIES.split(" ");
  if (current && !codes.includes(current)) codes.push(current);
  return [
    ...(current ? [] : [{ value: "", label: "Choose a country", placeholder: true }]),
    ...codes.map((value) => ({ value, label: names.of(value) ?? value })).sort((left, right) => left.label.localeCompare(right.label))
  ];
}

// Emails ---------------------------------------------------------------------

export type EmailDraft = { name: string; address: string; replyTo: string };

export function emailDraft(email: SiteEmail | null | undefined): EmailDraft {
  const named = /^(.*?)\s*<([^<>]+)>$/.exec(email?.from ?? "");
  return { name: named?.[1] ?? "", address: named?.[2] ?? email?.from ?? "", replyTo: email?.replyTo ?? "" };
}

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** An address at the site's own domain, to show what a full one looks like. */
export function exampleAddress(siteUrl: string | undefined): string {
  const own = siteUrl && URL.canParse(siteUrl) ? `orders@${new URL(siteUrl).hostname.replace(/^www\./, "")}` : "";
  return EMAIL.test(own) ? own : "orders@example.com";
}

export const addressProblem = (example: string) => `Enter a full email address, like ${example}.`;

export function validateEmail({ address, name, replyTo }: EmailDraft, example: string): ConfigErrors {
  // Every field empty goes back to the agency's sender. A name or reply-to needs an address to go with it.
  const unused = !address.trim() && !name.trim() && !replyTo.trim();
  return {
    ...(/[<>"]/.test(name) || name.trim().length > 80 ? { name: "Use up to 80 characters, without quotes or angle brackets." } : {}),
    ...(unused || EMAIL.test(address.trim()) ? {} : { "email.from": addressProblem(example) }),
    ...(!replyTo.trim() || EMAIL.test(replyTo.trim()) ? {} : { "email.replyTo": addressProblem(example) })
  };
}

/** Null uses the agency's sender. */
export function emailFromDraft({ address, name, replyTo }: EmailDraft): SiteEmail | null {
  if (!address.trim()) return null;
  return {
    from: name.trim() ? `${name.trim()} <${address.trim()}>` : address.trim(),
    ...(replyTo.trim() ? { replyTo: replyTo.trim() } : {})
  };
}
