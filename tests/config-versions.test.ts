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
  payments: { provider: "stripe", mode: "test", methods: ["card"] },
  email: { from: "orders@example.com" },
  secrets: { STRIPE_SECRET_KEY: { set: true, updatedAt: "2026-12-01" } },
  source: { shop: "stored", payments: "stored", email: "stored", credentials: { STRIPE_SECRET_KEY: "stored", RESEND_API_KEY: "environment" } }
};
const paused: SiteConfig = { ...base, version: 4, payments: { ...base.payments!, paused: true, pausedAt: "2026-12-22" } };

function editing(...sections: ("shop" | "payments" | "email")[]) {
  const versions = configVersions();
  versions.received(base);
  for (const section of sections) versions.editing(section, true);
  return versions;
}

test("edits kept through a reload save against the latest version", () => {
  const versions = editing("shop", "payments");
  versions.received(paused);
  assert.equal(versions.expected("shop"), 4);
  assert.equal(versions.expected("email"), 4);
});

test("edits to a section someone else changed never overwrite that change", () => {
  const versions = editing("shop", "payments");
  versions.received(paused);
  assert.equal(versions.expected("payments"), 3, "the API still asks for a reload");
  versions.received({ ...paused, version: 5, email: { from: "new@example.com" } });
  assert.equal(versions.expected("payments"), 3, "another reload doesn’t hide it");
  assert.equal(versions.expected("shop"), 5);
  // Reloading that section drops its edits, and new ones start from what it shows now.
  versions.editing("payments", false);
  versions.editing("payments", true);
  assert.equal(versions.expected("payments"), 5);
});

test("a reload starts the other sections again unless they have unsaved edits", () => {
  const versions = editing("shop", "payments");
  assert.deepEqual(versions.unedited("payments"), ["email"]);
  // A saved section can still hold a draft that matches what was saved.
  versions.editing("shop", false);
  assert.deepEqual(versions.unedited("payments"), ["shop", "email"]);
});

test("a section’s own save doesn’t hold back the edits beside it", () => {
  const versions = editing("shop", "payments");
  versions.received(paused, "payments");
  assert.equal(versions.expected("payments"), 4);
  assert.equal(versions.expected("shop"), 4);
});

test("a replaced key counts as a change to the section it belongs to", () => {
  const replaced = (name: string): SiteConfig => ({ ...base, version: 4, secrets: { ...base.secrets, [name]: { set: true, updatedAt: "2026-12-22" } } });
  const payments = editing("payments", "email");
  payments.received(replaced("STRIPE_SECRET_KEY"));
  assert.deepEqual([payments.expected("payments"), payments.expected("email")], [3, 4]);
  const email = editing("payments", "email");
  email.received(replaced("RESEND_API_KEY"));
  assert.deepEqual([email.expected("payments"), email.expected("email")], [4, 3]);
});
