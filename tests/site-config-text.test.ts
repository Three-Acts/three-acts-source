import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiRequestError } from "@three-acts/sdk";
import type { ShopPricing } from "../src/cms/site-config.ts";
import { siteConfigurationPath, workspaceRoute } from "../src/cms/workspace-paths.ts";
import {
  chargesHiddenDelivery, configFailure, countryOptions, currencyOptions, emailDraft, emailFromDraft,
  sameShopDraft, shopDraft, shopFromDraft, validateEmail, validateShop
} from "../src/components/dashboard/site-config-text.ts";

const shop: ShopPricing = {
  currency: "ZAR", vatRate: 0.155, pricesIncludeVat: true,
  shipping: { domesticCountry: "ZA", defaultCountry: null, delivery: true, domestic: 79.5, international: 450, freeOverInclVat: 1000, collection: 0 }
};
const refusal = (code: string, status: number, message: string, field?: string) =>
  new ApiRequestError("api", code, message, status, field ? { field } : undefined);

test("a site’s configuration has its own address", () => {
  assert.deepEqual(workspaceRoute(siteConfigurationPath("cedar", "shop")), { type: "site-configuration", workspaceSlug: "cedar", siteSlug: "shop" });
  assert.equal(workspaceRoute("/workspaces/cedar/shop/other").type, "invalid");
  assert.equal(workspaceRoute("/workspaces/cedar/members/configuration").type, "invalid");
});

test("saving pricing without a change sends back what was saved, including settings the screen doesn’t show", () => {
  assert.deepEqual(shopFromDraft(shopDraft(shop), shop), shop);
});

test("VAT is typed as a percentage without rounding noise", () => {
  for (const [rate, text] of [[0.15, "15"], [0.07, "7"], [0.2, "20"], [0.0825, "8.25"], [0, "0"]] as const) {
    assert.equal(shopDraft({ ...shop, vatRate: rate }).vat, text);
    assert.equal(shopFromDraft({ ...shopDraft(shop), vat: text }, shop).vatRate, rate);
  }
});

test("amounts must be plain numbers with up to two decimals", () => {
  assert.deepEqual(validateShop(shopDraft(shop)), {});
  assert.deepEqual(Object.keys(validateShop(shopDraft(null))), ["currency", "country", "vat"]);
  assert.deepEqual(Object.keys(validateShop({ ...shopDraft(null), delivery: true })), ["currency", "country", "vat", "domestic", "international"]);
  const draft = { ...shopDraft(shop), domestic: "1,000", international: "-1", freeOver: "10.999", vat: "101" };
  assert.deepEqual(Object.keys(validateShop(draft)), ["vat", "domestic", "international", "freeOver"]);
  assert.equal(shopFromDraft({ ...shopDraft(shop), domestic: "79,50" }, shop).shipping.domestic, 79.5);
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

test("changing VAT keeps a fee the shop already charges, and changing delivery ends it", () => {
  const older: ShopPricing = { ...shop, shipping: { ...shop.shipping, delivery: undefined } };
  const saved = shopDraft(older);
  assert.deepEqual(shopFromDraft({ ...saved, vat: "10" }, older), { ...older, vatRate: 0.1 });
  const stopped = { ...saved, keepFees: false };
  assert.equal(sameShopDraft(stopped, saved), false);
  assert.equal(shopFromDraft(stopped, older).shipping.domestic, 0);
  assert.equal(shopFromDraft({ ...stopped, delivery: true }, older).shipping.domestic, 79.5);
});

test("fees charged while delivery is off are pointed out", () => {
  const shipping = { ...shop.shipping, delivery: undefined };
  assert.equal(chargesHiddenDelivery({ ...shop, shipping }), true);
  assert.equal(chargesHiddenDelivery({ ...shop, shipping: { ...shipping, freeOverInclVat: 0 } }), false);
  assert.equal(chargesHiddenDelivery({ ...shop, shipping: { ...shipping, domestic: 0, international: 0 } }), false);
  assert.equal(chargesHiddenDelivery(shop), false);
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
  assert.deepEqual(Object.keys(validateEmail({ name: "A <b>", address: "shop", replyTo: "x" })), ["name", "email.from", "email.replyTo"]);
});

test("a refused save shows the API’s message under its field or above the button", () => {
  assert.deepEqual(configFailure(refusal("invalid", 422, "Paste it again.", "secrets.KEY"), ["secrets.KEY"]), { fields: { "secrets.KEY": "Paste it again." } });
  for (const [code, status] of [["forbidden", 403], ["email_sender_active", 409], ["secrets_unconfigured", 503]] as const) {
    assert.deepEqual(configFailure(refusal(code, status, "The reason."), []), { fields: {}, message: "The reason.", changed: false });
  }
  assert.equal(configFailure(refusal("config_changed", 409, "Reload before saving."), []).changed, true);
  assert.match(configFailure(new ApiRequestError("network", "network_error", "Offline."), []).message!, /What you entered is kept/);
});
