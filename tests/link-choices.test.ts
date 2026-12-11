import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { CmsCollection, CmsRecord, LinkField } from "@three-acts/authoring/cms";
import { collectionItemChoices, linkTypeChoices, selectedCollectionItemKey } from "../src/lib/link-choices.ts";
import { acceptsMediaFile, contentTypeForFileName, fileNameFromUrl, mediaFileOptions } from "../src/lib/media-files.ts";

const bare: LinkField = { key: "website", label: "Website", type: "link" };
const configured: LinkField = {
  ...bare,
  pages: [{ id: "about", label: "About", href: "/about" }],
  collections: [
    { id: "articles", label: "Articles", items: [{ id: "a1", label: "Launch notes", href: "/blog/launch" }] },
    { id: "products", label: "Products", items: [{ id: "a1", label: "Starter kit", href: "/shop/starter" }] },
    { id: "empty", label: "Empty", items: [] }
  ],
  sections: [{ id: "faq", label: "FAQ", href: "/faq#top" }]
};

describe("link type choices", () => {
  it("offers only the types a field has destinations for", () => {
    assert.deepEqual(linkTypeChoices(bare), ["url", "email", "phone", "file"]);
    assert.deepEqual(linkTypeChoices(configured), ["url", "page", "collection", "email", "phone", "file"]);
  });

  it("never offers Page section unless the value already uses it", () => {
    assert.equal(linkTypeChoices(configured, "url").includes("section"), false);
    assert.deepEqual(linkTypeChoices(configured, "section"), ["url", "page", "collection", "section", "email", "phone", "file"]);
  });

  it("keeps a stored type visible after its destinations are removed", () => {
    assert.deepEqual(linkTypeChoices(bare, "page"), ["url", "page", "email", "phone", "file"]);
  });
});

describe("collection item choices", () => {
  it("flattens items into one grouped list with positional keys", () => {
    const choices = collectionItemChoices(configured);
    assert.deepEqual(choices.map((choice) => [choice.key, choice.group, choice.label]), [
      ["0:0", "Articles", "Launch notes"],
      ["1:0", "Products", "Starter kit"]
    ]);
  });

  it("finds the stored item even when ids repeat across collections", () => {
    const choices = collectionItemChoices(configured);
    assert.equal(selectedCollectionItemKey(choices, { collectionId: "products", recordId: "a1" }), "1:0");
    assert.equal(selectedCollectionItemKey(choices, { collectionId: "products", recordId: "gone" }), "");
  });
});

describe("Media Library files", () => {
  const media: CmsCollection = {
    id: "media-library",
    label: "Media Library",
    tableName: "media_library",
    settingsView: "media",
    titleField: "assetName",
    fields: [
      { key: "assetName", label: "Asset name", type: "text" },
      { key: "file", label: "File", type: "asset", bucket: "cms-assets" }
    ],
    listColumns: []
  };
  const record = (id: string, values: CmsRecord["values"]) => ({ id, values }) as CmsRecord;

  it("lists each uploaded file once, named by the asset, sorted by name", () => {
    const options = mediaFileOptions([media], new Map([[media.id, [
      record("2", { assetName: "Quickstart guide", file: "https://cdn.example/docs/quickstart%20guide.pdf" }),
      record("1", { assetName: "", file: "https://cdn.example/img/hero.jpg?w=800" }),
      record("3", { assetName: "Duplicate", file: "https://cdn.example/img/hero.jpg?w=800" }),
      record("4", { assetName: "No file", file: "" })
    ]]]));
    assert.deepEqual(options.map((option) => [option.label, option.fileName, option.contentType]), [
      ["hero.jpg", "hero.jpg", "image/jpeg"],
      ["Quickstart guide", "quickstart guide.pdf", "application/pdf"]
    ]);
  });

  it("ignores collections that are not the Media Library", () => {
    assert.deepEqual(mediaFileOptions([{ ...media, settingsView: undefined }], new Map([[media.id, [record("1", { file: "https://cdn.example/a.pdf" })]]])), []);
  });

  it("filters by the field's accept list", () => {
    const pdf = { id: "1", label: "Guide", href: "https://cdn.example/guide.pdf", fileName: "guide.pdf", contentType: "application/pdf" };
    const photo = { id: "2", label: "Hero", href: "https://cdn.example/hero.jpg", fileName: "hero.jpg", contentType: "image/jpeg" };
    assert.equal(acceptsMediaFile(pdf, ".pdf,.txt"), true);
    assert.equal(acceptsMediaFile(photo, ".pdf,.txt"), false);
    assert.equal(acceptsMediaFile(photo, "image/*"), true);
    assert.equal(acceptsMediaFile(photo, undefined), true);
  });

  it("derives names and types from URLs", () => {
    assert.equal(fileNameFromUrl("https://cdn.example/a/b/My%20File.PDF#page=2"), "My File.PDF");
    assert.equal(contentTypeForFileName("My File.PDF"), "application/pdf");
    assert.equal(contentTypeForFileName("archive"), undefined);
  });
});
