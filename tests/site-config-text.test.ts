import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiRequestError } from "@three-acts/sdk";
import type { ShopPricing } from "../src/cms/site-config.ts";
import {
  configFieldErrors, countryOptions, currencyOptions, emailDraft, emailFromDraft, exampleAddress, isConfigChanged,
  sameShopDraft, shopDraft, shopFromDraft, tidyShopDraft, validateEmail, validateShop
} from "../src/components/settings/site-config-text.ts";

const shop: ShopPricing = {
  currency: "ZAR", vatRate: 0.155, pricesIncludeVat: true,
  shipping: { domesticCountry: "ZA", defaultCountry: null, delivery: true, domestic: 79.5, international: 450, freeOverInclVat: 1000, collection: 0 }
};
const refusal = (code: string, status: number, message: string, field?: string) =>
  new ApiRequestError("api", code, message, status, field ? { field } : undefined);

test("a site without saved shop settings opens with defaults, and its first save stores them", () => {
  const draft = shopDraft(null);
  assert.deepEqual([draft.currency, draft.vat, draft.pricesIncludeVat, draft.country, draft.delivery], ["USD", "0%", true, "", false]);
  assert.deepEqual(validateShop(draft), { country: "Choose your country." });
  assert.deepEqual(shopFromDraft({ ...draft, country: "ZA" }, null), {
    currency: "USD", vatRate: 0, pricesIncludeVat: true,
    shipping: { domesticCountry: "ZA", delivery: false, domestic: 0, international: 0, freeOverInclVat: 0, collection: 0 }
  });
});

test("saving pricing without a change sends back what was saved, including settings the screen doesn’t show", () => {
  assert.deepEqual(shopFromDraft(shopDraft(shop), shop), shop);
});

test("VAT reads as a percentage without rounding noise", () => {
  for (const [rate, text] of [[0.15, "15%"], [0.07, "7%"], [0.2, "20%"], [0.0825, "8.25%"], [0, "0%"]] as const) {
    assert.equal(shopDraft({ ...shop, vatRate: rate }).vat, text);
    assert.equal(shopFromDraft({ ...shopDraft(shop), vat: text }, shop).vatRate, rate);
  }
  assert.deepEqual(["15", " 15 % ", "15,5"].map((vat) => shopFromDraft({ ...shopDraft(shop), vat }, shop).vatRate), [0.15, 0.15, 0.155]);
  assert.equal(tidyShopDraft({ ...shopDraft(shop), vat: "150" }).vat, "150%", "a rate that’s too high still reads as one");
});

test("amounts read in the shop’s currency however they’re typed", () => {
  const usd = { ...shopDraft(null), delivery: true, country: "US", international: "0" };
  for (const text of ["5", "5.00", "$5", "$ 5.00", "5,00", "USD 5", "5 usd"]) {
    assert.equal(tidyShopDraft({ ...usd, domestic: text }).domestic, "$5.00", text);
    assert.equal(shopFromDraft({ ...usd, domestic: text }, null).shipping.domestic, 5, text);
  }
  assert.equal(tidyShopDraft({ ...usd, domestic: "1,000" }).domestic, "$1,000.00");
  assert.equal(tidyShopDraft({ ...usd, domestic: "five" }).domestic, "five");
  const moved = tidyShopDraft({ ...usd, domestic: "$5.00", currency: "EUR" }, "USD");
  assert.equal(moved.domestic, "€5.00", "a new currency keeps the number");
});

test("a rate and amounts that can’t be read are named under their fields", () => {
  assert.deepEqual(validateShop(shopDraft(shop)), {});
  assert.deepEqual(Object.keys(validateShop({ ...shopDraft(null), delivery: true })), ["country", "domestic", "international"]);
  const draft = { ...shopDraft(shop), currency: "USD", domestic: "abc", international: "-1", freeOver: "10.999", vat: "150" };
  const amount = "Enter an amount, like $5.00.";
  assert.deepEqual(validateShop(draft), { vat: "Enter a number from 0 to 100.", domestic: amount, international: amount, freeOver: amount });
  assert.deepEqual(validateShop({ ...draft, vat: "", delivery: false }), { vat: "Enter a number from 0 to 100." });
});

test("free delivery is optional: empty means never, 0 means every order", () => {
  const freeOver = (value: string) => shopFromDraft({ ...shopDraft(shop), freeOver: value }, shop).shipping.freeOverInclVat;
  assert.deepEqual(["", " ", "0", "500"].map(freeOver), [null, null, 0, 500]);
  const never = { ...shop, shipping: { ...shop.shipping, freeOverInclVat: null } };
  assert.equal(shopDraft(never).freeOver, "");
  assert.deepEqual(shopFromDraft(shopDraft(never), never), never);
});

test("turning delivery off saves zeros, because the API charges saved fees either way", () => {
  const draft = { ...shopDraft(shop), delivery: false, domestic: "not a number" };
  assert.deepEqual(validateShop(draft), {});
  const off = shopFromDraft(draft, shop);
  assert.deepEqual([off.shipping.delivery, off.shipping.domestic, off.shipping.international, off.shipping.freeOverInclVat], [false, 0, 0, 0]);
  assert.equal(sameShopDraft(draft, shopDraft(off)), true, "hidden amounts aren’t unsaved changes");
  assert.equal(sameShopDraft({ ...draft, delivery: true }, shopDraft(off)), false);
  // Zeros nobody chose would make delivery free on every order once it's turned on.
  assert.deepEqual([shopDraft(off).domestic, shopDraft(off).freeOver], ["", ""]);
});

test("a fee charged without delivery shows, so it can be turned off", () => {
  const older = (shipping: Partial<ShopPricing["shipping"]>): ShopPricing => ({ ...shop, shipping: { ...shop.shipping, delivery: undefined, ...shipping } });
  assert.equal(shopDraft(older({})).delivery, true);
  assert.equal(shopDraft(older({ freeOverInclVat: 0 })).delivery, false, "every order is free");
  assert.equal(shopDraft(older({ domestic: 0, international: 0 })).delivery, false);
  assert.equal(shopFromDraft({ ...shopDraft(older({})), delivery: false }, older({})).shipping.domestic, 0);
});

test("a saved currency or country stays selectable even when it isn’t listed", () => {
  assert.ok(currencyOptions("ISK").some(({ value }) => value === "ISK"));
  assert.ok(countryOptions("XK").some(({ value }) => value === "XK"));
  const countries = countryOptions("ZA");
  assert.equal(new Set(countries.map(({ value }) => value)).size, 249);
  assert.deepEqual(countries.filter(({ label, value }) => label === value), []);
  assert.equal(countries.find(({ value }) => value === "ZA")?.label, "South Africa");
});

test("a sender keeps its name and address apart", () => {
  const email = { from: "Cedar Shop <shop@cedar.example>", replyTo: "help@cedar.example" };
  assert.deepEqual(emailFromDraft(emailDraft(email)), email);
  assert.deepEqual(emailFromDraft(emailDraft({ from: "shop@cedar.example" })), { from: "shop@cedar.example" });
  assert.deepEqual(Object.keys(validateEmail({ name: "A <b>", address: "shop", replyTo: "x" }, "orders@cedar.example")), ["name", "email.from", "email.replyTo"]);
});

test("empty fields use the agency’s sender, and a name alone needs an address", () => {
  const empty = { name: "", address: " ", replyTo: "" };
  assert.deepEqual(validateEmail(empty, "orders@cedar.example"), {});
  assert.equal(emailFromDraft(empty), null);
  const problem = { "email.from": "Enter a full email address, like orders@cedar.example." };
  assert.deepEqual(validateEmail({ ...empty, name: "Cedar" }, "orders@cedar.example"), problem);
  assert.deepEqual(validateEmail({ ...empty, replyTo: "help@cedar.example" }, "orders@cedar.example"), problem);
});

test("the example address uses the site’s own domain", () => {
  assert.equal(exampleAddress("https://www.threeacts.dev/shop"), "orders@threeacts.dev");
  assert.deepEqual([undefined, "nope", "http://localhost:4321"].map(exampleAddress), Array(3).fill("orders@example.com"));
});

test("a refused save goes under its field when the page has it", () => {
  const address = refusal("invalid", 422, "Check the address.", "email.from");
  assert.deepEqual(configFieldErrors(address, ["email.from"]), { "email.from": "Check the address." });
  assert.equal(configFieldErrors(address, ["shop.vatRate"]), undefined);
  assert.equal(configFieldErrors(refusal("forbidden", 403, "The reason."), ["email.from"]), undefined);
  assert.equal(isConfigChanged(refusal("config_changed", 409, "Reload before saving.")), true);
  assert.equal(isConfigChanged(new Error("offline")), false);
});
