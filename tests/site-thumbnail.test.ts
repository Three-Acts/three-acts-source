import assert from "node:assert/strict";
import { test } from "node:test";
import { siteThumbnail } from "../src/lib/site-thumbnail";

const site = {
  slug: "sample", name: "Sample", siteUrl: "https://www.example.org",
  previewImageUrl: "https://sample.vercel.app/three-acts-thumbnail.jpg",
  hosting: { state: "ready", step: "complete", visibility: "private", stagingUrl: "https://sample-stage.vercel.app" }
} as const;

test("the default thumbnail belongs to the main site and a staging switch updates the destination too", () => {
  assert.deepEqual(siteThumbnail(site, false, 0), {
    src: site.previewImageUrl, siteUrl: site.siteUrl, staging: false, canSwitch: true, generated: true
  });
  assert.deepEqual(siteThumbnail(site, true, 72), {
    src: site.hosting.stagingUrl + "/three-acts-thumbnail.jpg?v=72", siteUrl: site.hosting.stagingUrl,
    staging: true, canSwitch: true, generated: true
  });
});

test("custom images and sites without a ready staging binding stay on the main site", () => {
  const previewImageUrl = "https://images.example.org/cover.jpg?name=abc";
  for (const hosting of [undefined, { ...site.hosting, state: "working" as const }, { ...site.hosting, stagingUrl: "https://sample.vercel.app.example.org" }]) {
    const result = siteThumbnail({ ...site, hosting, previewImageUrl }, true, 41);
    assert.deepEqual(result, { src: previewImageUrl, staging: false, canSwitch: false, generated: false, siteUrl: site.siteUrl });
  }
  assert.equal(siteThumbnail({ name: "CMS", slug: "cms" }, false, 0).src, undefined);
});
