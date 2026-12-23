import assert from "node:assert/strict";
import test from "node:test";
import { canonicalFor, pagePreview, previewUrl, readSiteDefaults } from "../src/components/settings/page-settings/seo.ts";
import type { CmsRecord } from "../src/cms/types.ts";

const template = "%s · Studio";
const route = { path: "/about", title: "About", description: "Meet our team." };

test("search and sharing use the validated canonical origin while the live page uses its serving host", () => {
  const serving = "https://shop.example";
  const canonical = "https://brand.example";
  assert.equal(canonicalFor("/services", serving), "https://shop.example/services");
  assert.equal(previewUrl("/services", serving, canonical), "https://brand.example/services");
  assert.equal(previewUrl("/offers/", serving, canonical), "https://brand.example/offers/");
  assert.equal(previewUrl("https://other.example/path", serving, canonical), "https://other.example/path");
  assert.equal(previewUrl("/services", serving), "https://shop.example/services");
  assert.equal(previewUrl("/services", ""), "/services");
});

test("the search preview follows Web's head even with distinct internal search and sharing values", () => {
  const values = {
    pageName: "About label", metaTitle: "The studio", metaDescription: "Our work.",
    ogTitle: "For sharing", ogDescription: "Shared story.",
    searchTitle: "Unused override", searchDescription: "Unused snippet."
  };
  assert.deepEqual(pagePreview(values, template, route), {
    title: "The studio", renderedTitle: "The studio · Studio", description: "Our work.",
    socialTitle: "For sharing", socialDescription: "Shared story.", image: ""
  });
  assert.equal(values.searchTitle, "Unused override");
});

test("empty meta fields use route defaults, share the raw title and never substitute the private label", () => {
  const values = { pageName: "Internal", metaTitle: "", metaDescription: "" };
  assert.deepEqual(pagePreview(values, template, route), {
    title: "About", renderedTitle: "About · Studio", description: "Meet our team.",
    socialTitle: "About", socialDescription: "Meet our team.", image: ""
  });
  assert.equal(pagePreview(values, template).renderedTitle, "");
  assert.equal(pagePreview(values, "", route).renderedTitle, "About");
  const settings = readSiteDefaults({ values: { titleTemplate: template } } as CmsRecord);
  assert.equal(settings.titleTemplate, template);
});

test("values an earlier version saved are previewed with the website’s fallback order", () => {
  const image = (src: string) => JSON.stringify({ src, alt: "" });
  const old = { searchTitle: "Old title", searchDescription: "Old words.", searchImage: image("https://x.test/old.jpg") };
  assert.deepEqual(pagePreview(old, template, route), {
    title: "Old title", renderedTitle: "Old title · Studio", description: "Old words.",
    socialTitle: "Old title", socialDescription: "Old words.", image: "https://x.test/old.jpg"
  });
  const newer = pagePreview({ ...old, metaTitle: "New", metaDescription: "New words.", ogImage: image("https://x.test/new.jpg") }, template, route);
  assert.deepEqual([newer.title, newer.description, newer.image], ["New", "New words.", "https://x.test/new.jpg"]);
});
