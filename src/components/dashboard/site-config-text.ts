import {
  PAUSE_SETTLES_MS,
  type AffectedPayments, type ConfigSource, type PaymentProvider, type ShopPricing, type SiteConfig, type SiteEmail, type SitePayments
} from "../../cms/site-config";
import { formatDateTime } from "../../lib/format";
import { KEPT_COPY, refusalMessage, serviceMessage } from "./action-toasts";
import { fieldRefusal } from "./dialog-errors";

/** A site's configuration as form values, and the wording around it, kept apart from the screen so it can be tested without rendering. */

export type ConfigErrors = Partial<Record<string, string>>;

/** Where a failed save belongs: under the field it names, or above the button. `changed` asks for a reload. */
export function configFailure(error: unknown, fields: readonly string[]): { fields: ConfigErrors; message?: string; changed?: boolean } {
  const refusal = fieldRefusal(error);
  if (refusal && fields.includes(refusal.field)) return { fields: { [refusal.field]: refusal.message } };
  const message = refusalMessage(error) ?? serviceMessage(error) ?? KEPT_COPY;
  return { fields: {}, message, changed: (error as { code?: unknown } | null)?.code === "config_changed" };
}

// Shop pricing ---------------------------------------------------------------

export type ShopDraft = {
  currency: string;
  vat: string;
  pricesIncludeVat: boolean;
  country: string;
  delivery: boolean;
  domestic: string;
  international: string;
  freeOver: string;
  /** Older settings charge a fee without asking for an address. It stays until someone changes delivery. */
  keepFees: boolean;
};

const EMPTY_SHOP: ShopDraft = { currency: "", vat: "", pricesIncludeVat: true, country: "", delivery: false, domestic: "", international: "", freeOver: "", keepFees: false };

/** 0.15 → "15", without floating-point noise. */
const percent = (rate: number) => String(Math.round(rate * 1_000_000) / 10_000);

export function shopDraft(shop: ShopPricing | null): ShopDraft {
  if (!shop) return EMPTY_SHOP;
  const { shipping } = shop;
  // Zeros saved because delivery was off aren't fees anyone chose. Turning it on starts empty.
  const unset = !shipping.delivery && !shipping.domestic && !shipping.international;
  const amount = (value: number | null) => unset || value === null ? "" : String(value);
  return {
    currency: shop.currency, vat: percent(shop.vatRate), pricesIncludeVat: shop.pricesIncludeVat,
    country: shipping.domesticCountry, delivery: Boolean(shipping.delivery),
    domestic: amount(shipping.domestic), international: amount(shipping.international), freeOver: amount(shipping.freeOverInclVat),
    keepFees: chargesHiddenDelivery(shop)
  };
}

/** Amounts hidden while delivery is off don't count as a change. */
export function sameShopDraft(left: ShopDraft, right: ShopDraft): boolean {
  const shown = (draft: ShopDraft) => JSON.stringify(draft.delivery ? draft : { ...draft, domestic: "", international: "", freeOver: "" });
  return shown(left) === shown(right);
}

/** The API charges saved fees whether or not the shop asks for a delivery address. */
export function chargesHiddenDelivery(shop: ShopPricing | null): boolean {
  return Boolean(shop && !shop.shipping.delivery && shop.shipping.freeOverInclVat !== 0 && (shop.shipping.domestic || shop.shipping.international));
}

/** A plain number. "79,50" is read as 79.50; "1,000" is refused rather than guessed at. */
function decimal(text: string, places: number): number | undefined {
  const value = text.trim().replace(/^(\d+),(\d{1,2})$/, "$1.$2");
  return new RegExp(`^\\d{1,12}(\\.\\d{1,${places}})?$`).test(value) ? Number(value) : undefined;
}

export function validateShop(draft: ShopDraft): ConfigErrors {
  const errors: ConfigErrors = {};
  if (!draft.currency) errors.currency = "Choose a currency.";
  if (!draft.country) errors.country = "Choose a country.";
  const vat = decimal(draft.vat, 2);
  if (vat === undefined || vat > 100) errors.vat = "Enter a percentage from 0 to 100, like 15.";
  for (const key of draft.delivery ? ["domestic", "international", "freeOver"] as const : []) {
    if (key === "freeOver" && !draft.freeOver.trim()) continue;
    if (decimal(draft[key], 2) === undefined) errors[key] = "Enter an amount like 80 or 79.50, without spaces or symbols.";
  }
  return errors;
}

/** The whole section, keeping settings this screen doesn't show. Call after `validateShop` finds nothing. */
export function shopFromDraft(draft: ShopDraft, saved: ShopPricing | null): ShopPricing {
  const money = (text: string) => decimal(text, 2) ?? 0;
  const fee = (text: string) => draft.delivery ? money(text) : 0;
  // With delivery off the fees are hidden, so they're saved as zeros: the API would charge them.
  // Fees already charged that way stay as they are until someone changes delivery.
  const { domestic, international, freeOverInclVat } = draft.keepFees && !draft.delivery && saved ? saved.shipping : {
    domestic: fee(draft.domestic),
    international: fee(draft.international),
    freeOverInclVat: draft.delivery && !draft.freeOver.trim() ? null : fee(draft.freeOver)
  };
  return {
    currency: draft.currency,
    vatRate: Math.round(money(draft.vat) * 100) / 10_000,
    pricesIncludeVat: draft.pricesIncludeVat,
    shipping: {
      ...saved?.shipping,
      domesticCountry: draft.country,
      delivery: draft.delivery === Boolean(saved?.shipping.delivery) ? saved?.shipping.delivery : draft.delivery,
      domestic,
      international,
      freeOverInclVat,
      collection: 0
    }
  };
}

const COMMON_CURRENCIES = ["ZAR", "USD", "EUR", "GBP", "AUD", "CAD", "NZD", "CHF", "AED", "BWP", "NAD", "KES", "NGN"];

/** Currencies the payment providers accept come first; the saved one is always there. */
export function currencyOptions(current: string, providers: PaymentProvider[] = []) {
  const names = new Intl.DisplayNames("en", { type: "currency" });
  const codes = [...new Set([...providers.flatMap(({ currencies }) => currencies), ...COMMON_CURRENCIES, ...(current ? [current] : [])])];
  return [
    ...(current ? [] : [{ value: "", label: "Choose a currency", placeholder: true }]),
    ...codes.map((value) => ({ value, label: `${value} · ${names.of(value) ?? value}` }))
  ];
}

/** ISO 3166-1 codes. */
const COUNTRIES = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW";

export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames("en", { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function countryOptions(current: string) {
  const codes = COUNTRIES.split(" ");
  if (current && !codes.includes(current)) codes.push(current);
  return [
    ...(current ? [] : [{ value: "", label: "Choose a country", placeholder: true }]),
    ...codes.map((value) => ({ value, label: countryName(value) })).sort((left, right) => left.label.localeCompare(right.label))
  ];
}

// Payments -------------------------------------------------------------------

export type PaymentsDraft = { provider: string; mode: "" | SitePayments["mode"]; methods: string[] };

export function paymentsDraft(payments: SitePayments | null | undefined, providers: PaymentProvider[]): PaymentsDraft {
  if (payments) return { provider: payments.provider, mode: payments.mode, methods: payments.methods };
  const only = providers.length === 1 ? providers[0] : undefined;
  return { provider: only?.id ?? "", mode: "test", methods: only?.methods.map(({ id }) => id) ?? [] };
}

export function paymentsStatus(payments: SitePayments | null | undefined): { label: string; tone: "success" | "attention" | "pending" | "neutral" } {
  if (!payments) return { label: "Not set up", tone: "neutral" };
  if (payments.paused) return { label: "Paused", tone: "attention" };
  return payments.mode === "live" ? { label: "Taking live payments", tone: "success" } : { label: "Test mode", tone: "pending" };
}

/** When the provider, mode and keys can change: a minute after the pause, or undefined while payments run. */
export function editableFrom(payments: SitePayments | null | undefined): number | undefined {
  if (!payments) return 0;
  return payments.paused && payments.pausedAt ? Date.parse(payments.pausedAt) + PAUSE_SETTLES_MS : undefined;
}

export type KeyRow = { name: string; label: string; source: ConfigSource; savedAt?: string };

export function keyRows(config: SiteConfig, provider: PaymentProvider | undefined): KeyRow[] {
  return (provider?.credentials ?? []).map(({ name, label }) => ({
    name, label, source: config.source.credentials?.[name] ?? (config.secrets?.[name] ? "stored" : "none"), savedAt: config.secrets?.[name]?.updatedAt
  }));
}

/** A saved key is only ever described, never shown. */
export function keyStatus({ savedAt, source }: Pick<KeyRow, "savedAt" | "source">): string {
  if (source === "stored") return savedAt ? `Saved · ${formatDateTime(savedAt, { dateOnly: true })}` : "Saved";
  return source === "environment" ? "Set in the API’s environment, not saved here" : "Not set";
}

/** One account's keys go together. Only keys that are all saved can be replaced one at a time. */
export function replacedTogether(rows: KeyRow[], accountChanges: boolean): boolean {
  return accountChanges || rows.some(({ source }) => source !== "stored");
}

export function missingKeys(rows: KeyRow[], entered: Record<string, string>, together: boolean): ConfigErrors {
  const started = rows.some(({ name }) => entered[name]?.trim());
  if (!together || !started) return {};
  return Object.fromEntries(rows.filter(({ name }) => !entered[name]?.trim()).map(({ name, label }) => [`secrets.${name}`, `Enter the ${label.toLowerCase()} too. Both keys are saved together.`]));
}

/** What stops the keys being saved. `secrets` is for the whole group, when there’s no box to put it under. */
export function keyErrors(rows: KeyRow[], entered: Record<string, string>, { canSave, needed, together }: { canSave: boolean; needed: boolean; together: boolean }): ConfigErrors {
  if (!needed || !rows.length || rows.some(({ name }) => entered[name]?.trim())) return missingKeys(rows, entered, together);
  return canSave
    ? Object.fromEntries(rows.map(({ name, label }) => [`secrets.${name}`, `Enter the ${label.toLowerCase()}.`]))
    : { secrets: "This needs new keys, and keys can’t be saved here yet. Ask your developer to set that up first." };
}

/** Only the keys someone typed. */
export function enteredKeys(entered: Record<string, string>): Record<string, string> | undefined {
  const filled = Object.entries(entered).map(([name, value]) => [name, value.trim()]).filter(([, value]) => value);
  return filled.length ? Object.fromEntries(filled) as Record<string, string> : undefined;
}

export function affectedPaymentsText({ attempts, total }: AffectedPayments): string {
  return [
    `${total} open ${total === 1 ? "payment" : "payments"} when the keys were replaced`,
    ...attempts.map(({ attemptId, createdAt, provider, reference, status }) => [reference ?? "No provider reference", provider, status, createdAt, attemptId].join(" · "))
  ].join("\n");
}

// Email ----------------------------------------------------------------------

export type EmailDraft = { name: string; address: string; replyTo: string };

export function emailDraft(email: SiteEmail | null | undefined): EmailDraft {
  const named = /^(.*?)\s*<([^<>]+)>$/.exec(email?.from ?? "");
  return { name: named?.[1] ?? "", address: named?.[2] ?? email?.from ?? "", replyTo: email?.replyTo ?? "" };
}

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export function validateEmail({ address, name, replyTo }: EmailDraft): ConfigErrors {
  return {
    ...(/[<>"]/.test(name) || name.trim().length > 80 ? { name: "Use up to 80 characters, without quotes or angle brackets." } : {}),
    ...(EMAIL.test(address.trim()) ? {} : { "email.from": "Enter a full email address, like orders@example.com." }),
    ...(!replyTo.trim() || EMAIL.test(replyTo.trim()) ? {} : { "email.replyTo": "Enter a full email address, or leave this empty." })
  };
}

export function emailFromDraft({ address, name, replyTo }: EmailDraft): SiteEmail {
  return {
    from: name.trim() ? `${name.trim()} <${address.trim()}>` : address.trim(),
    ...(replyTo.trim() ? { replyTo: replyTo.trim() } : {})
  };
}
