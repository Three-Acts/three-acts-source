import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createApiClient } from "@three-acts/sdk";
import { collectionRegistry } from "@three-acts/authoring/cms";
import type { CmsCollection, CmsRecord } from "../src/cms/types.ts";
import { assetMeta, detailsMeta, formatBytes, isAcceptedAssetFile, mediaTypeOf, toAsset, typeLabel, viewAssets } from "../src/components/assets/asset-files.ts";
import { assetUseSources, describeUses, findAssetUses, loadAssetUses, loadSiteAssetUses } from "../src/components/assets/asset-uses.ts";

function record(id: string, values: CmsRecord["values"], createdAt = "2026-12-01T10:00:00.000Z"): CmsRecord {
  return { id, values, status: "draft", createdAt, modifiedAt: createdAt } as CmsRecord;
}

const library = [
  record("a", { assetName: "studio-front.jpg", file: "/files/studio-front.jpg", fileType: "image/jpeg", fileSize: 182_000, width: 2400, height: 1600, altText: "The studio from the street", uploadedAt: "2026-12-03T09:00:00.000Z" }),
  record("b", { assetName: "tour.mp4", file: "/files/tour.mp4", fileType: "video/mp4", fileSize: 18_400_000, uploadedAt: "2026-12-05T09:00:00.000Z" }),
  record("c", { assetName: "price-list.pdf", file: "/files/price-list.pdf", fileType: "", fileSize: 640_000, uploadedAt: "2026-12-01T09:00:00.000Z" }),
  record("d", { assetName: "invoice-template.csv", file: "/files/invoice-template.csv", fileType: "text/csv", fileSize: 2_100, sensitive: true, uploadedAt: "2026-12-04T09:00:00.000Z" }),
  record("e", { assetName: "team.png", file: "/files/team.png", fileType: "image/png", fileSize: 90_000, width: 800, height: 600, altText: "", uploadedAt: "2026-12-02T09:00:00.000Z" })
].map(toAsset);

describe("asset files", () => {
  it("accepts images, video, PDF and CSV, by type or by extension when the browser gives none", () => {
    assert.equal(isAcceptedAssetFile({ name: "hero.webp", type: "image/webp" }), true);
    assert.equal(isAcceptedAssetFile({ name: "tour.mov", type: "video/quicktime" }), true);
    assert.equal(isAcceptedAssetFile({ name: "menu.pdf", type: "" }), true);
    assert.equal(isAcceptedAssetFile({ name: "prices.csv", type: "text/csv" }), true);
    assert.equal(isAcceptedAssetFile({ name: "setup.exe", type: "application/x-msdownload" }), false);
    assert.equal(isAcceptedAssetFile({ name: "notes.docx", type: "" }), false);
  });

  it("reads kind and type from the record, guessing from the name when the type is missing", () => {
    assert.deepEqual(library.map(({ kind }) => kind), ["image", "video", "document", "document", "image"]);
    assert.equal(library[2].mediaType, "application/pdf");
    assert.equal(mediaTypeOf("", "/files/photo.JPG?v=2"), "image/jpeg");
  });

  it("formats sizes in decimal units", () => {
    assert.equal(formatBytes(0), "");
    assert.equal(formatBytes(512), "512 B");
    assert.equal(formatBytes(2_100), "2 kB");
    assert.equal(formatBytes(182_000), "182 kB");
    assert.equal(formatBytes(18_400_000), "18.4 MB");
  });

  it("describes each kind the way the card and details pane show it", () => {
    assert.equal(assetMeta(library[0]), "2400 × 1600 · 182 kB");
    assert.equal(assetMeta(library[1]), "MP4 · 18.4 MB");
    assert.equal(typeLabel(library[0]), "Image · JPEG");
    assert.equal(typeLabel(library[2]), "Document · PDF");
    assert.equal(detailsMeta(library[0]), "JPG · 2400 × 1600 · 182 kB");
    assert.equal(detailsMeta(library[1]), "MP4 · 18.4 MB");
  });

  it("filters by kind, search and filter, then sorts", () => {
    const base = { filter: "all", kind: "all", query: "", sort: "uploaded-desc" } as const;
    assert.deepEqual(viewAssets(library, base).map(({ id }) => id), ["b", "d", "a", "e", "c"]);
    assert.deepEqual(viewAssets(library, { ...base, kind: "image" }).map(({ id }) => id), ["a", "e"]);
    assert.deepEqual(viewAssets(library, { ...base, query: "street" }).map(({ id }) => id), ["a"]);
    assert.deepEqual(viewAssets(library, { ...base, query: "invoice" }).map(({ id }) => id), ["d"]);
    assert.deepEqual(viewAssets(library, { ...base, filter: "missing-alt" }).map(({ id }) => id), ["e"]);
    assert.deepEqual(viewAssets(library, { ...base, filter: "sensitive" }).map(({ id }) => id), ["d"]);
    assert.deepEqual(viewAssets(library, { ...base, sort: "size-desc" }).map(({ id }) => id), ["b", "c", "a", "e", "d"]);
    assert.deepEqual(viewAssets(library, { ...base, sort: "name-asc" }).map(({ id }) => id), ["d", "c", "a", "e", "b"]);
  });
});

describe("asset uses", () => {
  const pages = { id: "pages", label: "Pages", titleField: "title", fields: [{ key: "title", label: "Title", type: "text" }, { key: "hero", label: "Hero image", type: "image" }, { key: "body", label: "Body", type: "richText" }] } as unknown as CmsCollection;
  const articles = { id: "articles", label: "Articles", titleField: "title", fields: [{ key: "title", label: "Title", type: "text" }, { key: "cover", label: "Cover", type: "image" }] } as unknown as CmsCollection;

  it("looks only in collections that can hold a file, never the library itself", () => {
    const sources = assetUseSources(collectionRegistry as CmsCollection[]).map(({ id }) => id);
    assert.ok(sources.length > 0);
    assert.ok(!sources.includes("media-library"));
  });

  it("finds a file in image values and rich text, once per field", () => {
    const uses = findAssetUses(pages, [
      record("p1", { title: "Home", hero: JSON.stringify({ src: "/files/studio-front.jpg", alt: "" }), body: "<p>No images</p>" }),
      record("p2", { title: "About", hero: "", body: "<img src=\"/files/studio-front.jpg\">" }),
      record("p3", { title: "Contact", hero: "/files/team.png" })
    ], ["/files/studio-front.jpg"]);
    assert.deepEqual(uses.map(({ recordTitle, fieldLabel }) => `${recordTitle} · ${fieldLabel}`), ["Home · Hero image", "About · Body"]);
  });

  it("names where a file is used for the delete confirmation", () => {
    const uses = [
      ...findAssetUses(pages, [record("p1", { title: "Home", hero: "/files/a.jpg" }), record("p2", { title: "About", hero: "/files/a.jpg" })], ["/files/a.jpg"]),
      ...findAssetUses(articles, [record("r1", { title: "Opening night", cover: "/files/a.jpg" })], ["/files/a.jpg"])
    ];
    assert.equal(describeUses(uses), "Two pages and one article");
  });

  it("keeps distinct nested fields and references in the live snapshot when the draft changes", () => {
    const lessons: CmsCollection = {
      id: "custom-lessons",
      label: "Lessons",
      tableName: "lessons",
      titleField: "title",
      listColumns: [],
      fields: [{
        key: "blocks", label: "Blocks", type: "object", cardinality: "multiple",
        fields: [
          { key: "poster", label: "Poster", type: "image" },
          { key: "caption", label: "Caption", type: "textarea", format: "rich-text" }
        ]
      }]
    };
    const url = "/files/poster.jpg";
    const block = (id: string, values: CmsRecord["values"]) => JSON.stringify({ id, values });
    const liveBlocks = JSON.stringify([
      block("x", { poster: JSON.stringify({ src: url, alt: "" }), caption: `[See the poster](${url})` }),
      block("y", { poster: url })
    ]);
    const current = record("l1", { title: "First lesson", blocks: JSON.stringify(["bad-json", block("z", { caption: `[Previous poster](${url})` })]) });
    current.liveValues = { blocks: liveBlocks };
    assert.deepEqual(assetUseSources([lessons]).map(({ id }) => id), ["custom-lessons"]);
    assert.deepEqual(
      findAssetUses(lessons, [current], [url]).map(({ fieldPath, fieldLabel }) => [fieldPath, fieldLabel]).sort(),
      [["blocks.caption", "Blocks › Caption"], ["blocks.poster", "Blocks › Poster"]]
    );
  });

  it("queries the selected site's visible schemas and retains confirmed uses after a partial failure", async () => {
    const url = "/files/cover.jpg";
    const custom = { ...articles, id: "custom-events", label: "Events" };
    const requested: string[] = [];
    const data = {
      async listRecords(id: string) {
        requested.push(id);
        if (id === "pages") throw new Error("Temporary read failure");
        assert.equal(id, "custom-events");
        return { records: [record("event", { title: "Workshop", cover: url })], total: 1 };
      }
    };
    const result = await loadAssetUses(data, [pages, custom], [url]);
    assert.deepEqual(requested, ["pages", "custom-events"]);
    assert.equal(result.complete, false);
    assert.deepEqual(result.uses.map(({ recordTitle }) => recordTitle), ["Workshop"]);
  });
});

it("checks JSON-LD cache variants without confusing similarly named assets", () => {
  const collection = collectionRegistry.find(item => item.id === "site-settings")!;
  const url = "https://cdn.example/uploads/hero.jpg";
  const page = record("settings", { schemaMarkup: JSON.stringify({ image: url + ".old" }) });
  page.liveValues = { schemaMarkup: JSON.stringify({ image: url + "?v=2" }) };
  const uses = findAssetUses(collection, [page], [url + "#full"]);
  assert.deepEqual(uses.map(use => [use.fieldPath, use.snapshot]), [["schemaMarkup", "published"]]);
});

it("marks partial lookup results incomplete even when the server returns a successful first page", async () => {
  const partial = { async listRecords() { return { records: [], total: 2 }; } };
  const lookup = await loadAssetUses(partial, collectionRegistry, ["/demo.jpg"]);
  assert.equal(lookup.complete, false);
});

it("sends only scoped library IDs and retains confirmed staging and live uses on a later batch failure", async () => {
  const ids = Array.from({ length: 101 }, (_, index) => String(index));
  const requested: string[][] = [];
  const use = {
    assetUrl: "/previous.jpg", collectionId: "articles", collectionLabel: "Articles", recordId: "intro",
    recordTitle: "Intro", fieldPath: "coverImage", fieldLabel: "Cover"
  };
  const client = createApiClient({
    baseUrl: "https://api.example.test/api",
    fetch: async (url, init) => {
      assert.equal(String(url), "https://api.example.test/api/cms/media/uses");
      assert.equal(init?.method, "POST");
      const body = JSON.parse(String(init?.body));
      assert.deepEqual(Object.keys(body), ["ids"]);
      requested.push(body.ids);
      if (requested.length === 2) throw new Error("Disconnected");
      return Response.json({ ok: true, data: { complete: true, uses: [
        { ...use, snapshot: "working", working: true, live: true },
        { ...use, snapshot: "staging" }
      ] } });
    }
  });
  const result = await loadSiteAssetUses(client.apiFetch, collectionRegistry, ids, new AbortController().signal);
  assert.deepEqual(requested, [ids.slice(0, 100), ids.slice(100)]);
  assert.equal(result.complete, false);
  assert.deepEqual(result.uses.map(({ snapshot, working, live }) => [snapshot, working, live]), [
    ["working", true, true], ["staging", false, false]
  ]);
});
