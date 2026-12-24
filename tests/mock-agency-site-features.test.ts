import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiRequestError, LEGACY_SITE_FEATURES, SITE_FEATURES } from "@three-acts/sdk";
import { createMockAgencyClient, resetMockAgency } from "../src/cms/mock-agency.ts";

function requestFailedWith(status: number) {
  return (error: unknown) => error instanceof ApiRequestError && error.status === status;
}

test("the mock persists explicit overrides per website and preserves inherited defaults", async (context) => {
  context.after(() => resetMockAgency());
  const owner = createMockAgencyClient(() => "person-cameron");
  const editor = createMockAgencyClient(() => "person-daniel");
  const workspace = "cedar-house";
  const defaults = { features: [...LEGACY_SITE_FEATURES], override: null };
  const extra = { available: [...SITE_FEATURES], defaults: [...LEGACY_SITE_FEATURES], inUse: {} };

  assert.deepEqual(await editor.siteFeatures(workspace, "shop"), { ...defaults, ...extra });
  assert.deepEqual(await owner.updateSiteFeatures(workspace, "shop", []), { features: [], override: [] });
  assert.deepEqual(await editor.siteFeatures(workspace, "shop"), { features: [], override: [], ...extra });
  assert.deepEqual(await editor.siteFeatures(workspace, "journal"), { ...defaults, ...extra });
  assert.deepEqual(await owner.siteFeatures("northline-goods", "shop"), { ...defaults, ...extra });

  const configured = await owner.updateSiteFeatures(workspace, "shop", ["forms"]);
  assert.deepEqual(configured, { features: ["forms"], override: ["forms"] });
  // Local responses should not mutate the stored agency state.
  configured.override?.push("auth");
  assert.deepEqual(await editor.siteFeatures(workspace, "shop"), { features: ["forms"], override: ["forms"], ...extra });
  assert.deepEqual(await owner.updateSiteFeatures(workspace, "shop", null), defaults);
  assert.deepEqual(await editor.siteFeatures(workspace, "shop"), { ...defaults, ...extra });

  await assert.rejects(owner.updateSiteFeatures(workspace, "shop", ["order-history"]), requestFailedWith(422));
  const checkoutFeatures = ["auth", "commerce", "order-history"];
  assert.deepEqual(await owner.updateSiteFeatures(workspace, "shop", ["commerce", "auth"]),
    { features: checkoutFeatures, override: checkoutFeatures });
});

test("the mock keeps a capability on while something uses it, also through the platform defaults", async (context) => {
  context.after(() => resetMockAgency());
  const owner = createMockAgencyClient(() => "person-cameron");
  const main = ["cedar-house", "main"] as const;
  const journal = ["fieldwork-studio", "journal"] as const;
  const inUse = (error: unknown) => error instanceof ApiRequestError && error.status === 409 && error.code === "capability_in_use";

  assert.deepEqual((await owner.siteFeatures(...main)).inUse, { forms: 4 });
  assert.deepEqual((await createMockAgencyClient(() => "person-daniel").siteFeatures(...main)).inUse, {}, "only for people who can switch it off");
  await assert.rejects(owner.updateSiteFeatures(...main, ["commerce"]), inUse);
  assert.deepEqual((await owner.updateSiteFeatures(...main, ["forms"])).features, ["forms"]);
  assert.deepEqual((await owner.siteFeatures(...journal)).inUse, { forms: 2, analytics: 1 });
  await assert.rejects(owner.updateSiteFeatures(...journal, null), inUse, "the defaults leave out analytics");
});

test("the mock distinguishes site managers, editors and users outside the workspace", async () => {
  const editor = createMockAgencyClient(() => "person-daniel");
  const otherWorkspace = createMockAgencyClient(() => "person-sofia");
  const signedOut = createMockAgencyClient(() => null);
  const site = ["cedar-house", "shop"] as const;

  await assert.rejects(editor.updateSiteFeatures(...site, []), requestFailedWith(403));
  await assert.rejects(otherWorkspace.siteFeatures(...site), requestFailedWith(404));
  await assert.rejects(otherWorkspace.updateSiteFeatures(...site, ["forms"]), requestFailedWith(404));
  await assert.rejects(editor.siteFeatures("cedar-house", "missing"), requestFailedWith(404));
  await assert.rejects(signedOut.siteFeatures(...site), requestFailedWith(401));
  await assert.rejects(signedOut.updateSiteFeatures(...site, null), requestFailedWith(401));
});
