import assert from "node:assert/strict";
import { test } from "node:test";
import { LEGACY_SITE_FEATURES, SITE_FEATURES, type SiteFeature } from "@three-acts/sdk";
import { capabilityOptions, chosenFeatures, defaultsLock, sameChoice, savedChoice, switchCapability } from "../src/components/dashboard/capability-rules.ts";

const defaults: SiteFeature[] = [...LEGACY_SITE_FEATURES];
const available: SiteFeature[] = [...SITE_FEATURES];
const own = (...features: SiteFeature[]) => ({ defaults: false, own: features });
const option = (options: ReturnType<typeof capabilityOptions>, feature: SiteFeature) => options.find((entry) => entry.feature === feature);

test("a capability in use stays on and says what uses it", () => {
  const context = { features: ["commerce", "forms"] as SiteFeature[], override: ["commerce", "forms"] as SiteFeature[], available, defaults, inUse: { forms: 4, auth: 2 } };
  const options = capabilityOptions(own("commerce", "forms"), context, true);
  assert.deepEqual(option(options, "forms"), { feature: "forms", label: "Website forms", checked: true, locked: true, reason: "In use by 4 forms" });
  assert.deepEqual(option(options, "commerce"), { feature: "commerce", label: "Storefront and checkout", checked: true, locked: false });
  assert.equal(option(options, "auth")?.locked, false, "nothing to lose while it’s off");
  assert.equal(option(options, "order-history")?.reason, "Needs shopper accounts");
  const one = capabilityOptions(own("commerce"), { ...context, features: ["commerce"], inUse: { commerce: 1 } }, true);
  assert.equal(option(one, "commerce")?.reason, "In use by 1 product");
});

test("order history follows accounts and checkout", () => {
  assert.deepEqual(switchCapability(["commerce"], "auth", true), ["auth", "commerce", "order-history"]);
  assert.deepEqual(switchCapability(["auth", "commerce", "order-history"], "auth", false), ["commerce"]);
  assert.deepEqual(switchCapability(["auth", "commerce", "order-history"], "commerce", false), ["auth", "order-history"]);
  assert.equal(option(capabilityOptions(own("auth"), {}, true), "order-history")?.locked, false);
  const both = option(capabilityOptions(own("auth", "commerce", "order-history"), {}, true), "order-history");
  assert.deepEqual([both?.checked, both?.locked, both?.reason], [true, true, "Comes with accounts and checkout"]);
});

test("the platform defaults show every option locked, and only guess when nobody says what they are", () => {
  const checked = (context: Parameters<typeof capabilityOptions>[1]) => {
    const options = capabilityOptions({ defaults: true, own: ["analytics"] }, context, true);
    assert.ok(options.every(({ locked, reason }) => locked && !reason));
    return options.map((entry) => entry.checked);
  };
  assert.deepEqual(checked({ defaults, override: ["analytics"], features: ["analytics"] }), [true, true, true, true, false]);
  assert.deepEqual(checked({ override: null, features: ["forms"] }), [false, false, true, false, false], "a site on the defaults shows them");
  assert.deepEqual(checked({}), [undefined, undefined, undefined, undefined, undefined]);
});

test("the defaults are locked while they would switch off something in use", () => {
  const site = (features: SiteFeature[], inUse: object) => ({ features, override: features, inUse });
  assert.equal(defaultsLock({ ...site(["forms"], { forms: 4 }), defaults }), undefined);
  assert.equal(defaultsLock({ ...site(["forms", "analytics"], { forms: 2, analytics: 1 }), defaults }), "Would turn off website analytics");
  assert.equal(defaultsLock({ ...site(["forms", "analytics"], { forms: 2, analytics: 1 }), defaults: [] }), "Would turn off capabilities in use");
  assert.equal(defaultsLock(site(["forms"], { forms: 4 })), "Could turn off website forms", "an API that doesn’t say what they are");
  assert.equal(defaultsLock(site(["forms"], {})), undefined);
  assert.equal(defaultsLock({ features: ["forms"], override: null, inUse: { forms: 1 } }), undefined, "already on them");
  assert.equal(defaultsLock({}), undefined);
});

test("only agency admins see what a site can’t have", () => {
  const context = { available: ["forms", "analytics"] as SiteFeature[] };
  assert.deepEqual(capabilityOptions(own(), context, false).map(({ feature }) => feature), ["forms", "analytics"]);
  const options = capabilityOptions(own(), context, true);
  assert.equal(options.length, SITE_FEATURES.length);
  assert.deepEqual([option(options, "commerce")?.locked, option(options, "commerce")?.reason], [true, "Not available on this site"]);
});

test("a choice saves what’s on, or null for the defaults", () => {
  const settings = { features: ["forms"] as SiteFeature[], override: ["forms"] as SiteFeature[] };
  assert.deepEqual(chosenFeatures(savedChoice(settings)), ["forms"]);
  assert.equal(chosenFeatures(savedChoice({ ...settings, override: null })), null);
  assert.equal(sameChoice(own("forms"), savedChoice(settings)), true);
  assert.equal(sameChoice(own(), savedChoice(settings)), false);
  assert.equal(sameChoice({ defaults: true, own: ["forms"] }, savedChoice(settings)), false);
  assert.equal(sameChoice({ defaults: true, own: [] }, { defaults: true, own: ["forms"] }), true);
});
