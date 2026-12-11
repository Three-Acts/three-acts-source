import assert from "node:assert/strict";
import { test } from "node:test";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ImageGalleryField, ImageValue } from "@three-acts/authoring/cms";

// The root test run has no tsconfig, so TSX compiles to classic `React.createElement` calls.
(globalThis as { React?: typeof React }).React = React;
const { ImageGalleryControl } = await import("../src/components/atoms/image-controls");
const { ImageDetails } = await import("../src/components/atoms/image-menu");
const { imageMetaLine } = await import("../src/components/atoms/file-utils");

const field: ImageGalleryField = { key: "gallery", label: "Gallery", type: "image-gallery", bucket: "cms-assets", accept: "image/*", maxItems: 3 };
const image = (name: string): ImageValue => ({ src: `https://cdn.test/${name}`, fileName: name, width: 1600, height: 1200, size: 240_000, alt: `Alt for ${name}` });
const noop = () => {};
const render = (images: ImageValue[], props: Partial<Parameters<typeof ImageGalleryControl>[0]> = {}) =>
  renderToStaticMarkup(createElement(ImageGalleryControl, {
    field, value: JSON.stringify(images), inputIdBase: "rec-gallery", isUploading: false,
    onAddFiles: noop, onAltChange: noop, onRemoveItem: noop, onReorder: noop, onReplaceItem: noop, ...props
  }));

test("an empty gallery is a plain drop zone", () => {
  const html = render([]);
  assert.match(html, /Drag your images here/);
  assert.doesNotMatch(html, /data-gallery-tile/);
  assert.equal(render([], { readOnly: true }), '<p class="m-0 text-ui text-cms-subtle">No images</p>');
});

test("images are tiles in one list with an Add tile last; the field itself is the drop zone", () => {
  const html = render([image("a.jpg"), image("b.jpg")]);
  assert.match(html, /<ul[^>]*aria-label="Gallery images"/);
  assert.equal(html.match(/data-gallery-tile=""/g)?.length, 2);
  assert.match(html, /aria-label="Image 2 of 2: b.jpg"[^>]*draggable="true"/);
  assert.match(html, /data-gallery-add=""[^>]*>.*Add images<\/button><\/li><\/ul>/);
  assert.match(html, /aria-label="Details for a.jpg"/);
  assert.match(html, /<input[^>]*id="rec-gallery-add"[^>]*type="file"/);
  assert.doesNotMatch(html, /Drag your images here/);
});

test("a full gallery swaps the Add tile for Maximum reached", () => {
  const html = render([image("a.jpg"), image("b.jpg"), image("c.jpg")]);
  assert.match(html, /Maximum reached<span class="sr-only">: 3 images<\/span>/);
  assert.doesNotMatch(html, /data-gallery-add/);
});

test("read-only keeps the tiles and their menus but drops the drop zone, Add tile and dragging", () => {
  const html = render([image("a.jpg")], { readOnly: true });
  assert.match(html, /data-gallery-tile/);
  assert.match(html, /aria-label="Details for a.jpg"/);
  assert.doesNotMatch(html, /draggable="true"|<article[^>]*tabindex|border-dashed|data-gallery-add|type="file"/);
});

test("an upload adds no spinner until the control starts one", () => {
  assert.doesNotMatch(render([image("a.jpg")], { isUploading: true }), /Uploading image/);
});

test("the image menu shows type, dimensions and size, and a named alt text field", () => {
  assert.equal(imageMetaLine(image("roastery-floor.jpg")), "JPG · 1600 × 1200 · 240 kB");
  assert.equal(imageMetaLine({ src: "/a" }, { width: 10, height: 20 }), "10 × 20");
  const editable = renderToStaticMarkup(createElement(ImageDetails, { image: image("a.jpg"), onAltChange: noop }));
  assert.match(editable, /Alt text<span class="sr-only"> for a.jpg<\/span>/);
  assert.match(editable, /Describes the image for screen readers\./);
  assert.match(editable, /data-asset-alt-text/);
  const readOnly = renderToStaticMarkup(createElement(ImageDetails, { image: image("a.jpg"), readOnly: true }));
  assert.match(readOnly, /readonly=""[^>]*value="Alt for a.jpg"/i);
  assert.doesNotMatch(readOnly, /data-asset-alt-text/);
});
