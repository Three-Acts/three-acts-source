import assert from "node:assert/strict";
import { test } from "node:test";
import type { SiteConfig } from "../src/cms/site-config.ts";
import { configVersions } from "../src/components/dashboard/config-versions.ts";

const base: SiteConfig = {
  version: 3,
  shop: {
    currency: "ZAR", vatRate: 0.15, pricesIncludeVat: true,
    shipping: { domesticCountry: "ZA", delivery: true, domestic: 80, international: 450, freeOverInclVat: null, collection: 0 }
  },
  email: { from: "orders@example.com" },
  source: { shop: "stored", email: "stored" }
};
const newSender: SiteConfig = { ...base, version: 4, email: { from: "new@example.com" } };

function editing(...sections: ("shop" | "email")[]) {
  const versions = configVersions();
  versions.received(base);
  for (const section of sections) versions.editing(section, true);
  return versions;
}

test("edits kept through a reload save against the latest version", () => {
  const versions = editing("shop");
  versions.received(newSender);
  assert.equal(versions.expected("shop"), 4);
  assert.equal(versions.expected("email"), 4);
});

test("edits to a section someone else changed never overwrite that change", () => {
  const versions = editing("shop", "email");
  versions.received(newSender);
  assert.equal(versions.expected("email"), 3, "the API still asks for a reload");
  versions.received({ ...newSender, version: 5 });
  assert.equal(versions.expected("email"), 3, "another reload doesn’t hide it");
  assert.equal(versions.expected("shop"), 5);
  // Reloading that section drops its edits, and new ones start from what it shows now.
  versions.editing("email", false);
  versions.editing("email", true);
  assert.equal(versions.expected("email"), 5);
});

test("a reload starts the other section again unless it has unsaved edits", () => {
  const versions = editing("shop", "email");
  assert.deepEqual(versions.unedited("email"), []);
  // A saved section can still hold a draft that matches what was saved.
  versions.editing("shop", false);
  assert.deepEqual(versions.unedited("email"), ["shop"]);
});

test("a section’s own save doesn’t hold back the edits beside it", () => {
  const versions = editing("shop", "email");
  versions.received(newSender, "email");
  assert.equal(versions.expected("email"), 4);
  assert.equal(versions.expected("shop"), 4);
});

test("a replaced key counts as a change to the email sender", () => {
  const versions = editing("shop", "email");
  versions.received({ ...base, version: 4, secrets: { RESEND_API_KEY: { set: true, updatedAt: "2026-12-22" } } });
  assert.deepEqual([versions.expected("shop"), versions.expected("email")], [4, 3]);
});
