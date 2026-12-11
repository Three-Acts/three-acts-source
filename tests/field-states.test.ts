import assert from "node:assert/strict";
import { test } from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReferenceField } from "../src/cms/types";

// The root test run has no tsconfig, so TSX compiles to classic `React.createElement` calls.
(globalThis as { React?: typeof React }).React = React;
const { CmsBackendProvider } = await import("../src/cms/backend-context");
const { mockCmsBackend } = await import("../src/cms/mock-adapter");
const { choosePrompt, mediaMetaLine } = await import("../src/components/atoms/file-utils");
const { Select } = await import("../src/components/atoms/select");
const { NumberInput } = await import("../src/components/atoms/number-input");
const { TagInput } = await import("../src/components/atoms/tag-input");
const { FileDropZone } = await import("../src/components/atoms/file-drop-zone");
const { ReferenceControl } = await import("../src/components/editor/reference-control");

test("a file card's meta line is the type, then the size (FileCard Detail)", () => {
  assert.equal(mediaMetaLine("cedar-house-launch.mp4", 48_200_000, "video/mp4"), "MP4 · 48.2 MB");
  assert.equal(mediaMetaLine("press-kit.pdf", 2_400_000), "PDF · 2.4 MB");
  // No extension: the content type names it.
  assert.equal(mediaMetaLine("download", 761, "application/pdf"), "PDF · 761 B");
  assert.equal(mediaMetaLine("logo.svg", undefined, undefined, "150 × 150"), "SVG · 150 × 150");
  assert.equal(mediaMetaLine("notes"), "");
});

test("a number is a plain input: no stepper buttons", () => {
  const html = renderToStaticMarkup(React.createElement(NumberInput, { onValueChange() {}, value: 6 }));
  assert.match(html, /<input[^>]*value="6"/);
  assert.doesNotMatch(html, /Increase|Decrease/);
});

test("read-only tags sit on a 32 row as 22 chips", () => {
  const html = renderToStaticMarkup(React.createElement(TagInput, { onChange() {}, readOnly: true, value: "coffee, roastery" }));
  assert.match(html, /<ul aria-label="Tags" class="[^"]*min-h-control[^"]*items-center/);
  assert.equal(html.match(/h-5\.5/g)?.length, 2);
});

test("an empty tag input says Add a tag", () => {
  const html = renderToStaticMarkup(React.createElement(TagInput, { onChange() {}, value: "" }));
  assert.match(html, /placeholder="Add a tag"/);
});

test("a drop zone is a control frame, so an invalid field turns its dashed edge red", () => {
  const html = renderToStaticMarkup(React.createElement(FileDropZone, { inputId: "film", onFiles() {}, title: "Drag your video here" }));
  assert.match(html, /class="cms-control-frame [^"]*border-dashed/);
});

test("a read-only reference stays purple at full strength with a lock, not a disabled picker", () => {
  const client: ReferenceField = { key: "client", label: "Client", type: "reference", collectionId: "clients", cardinality: "single" };
  const html = renderToStaticMarkup(React.createElement(CmsBackendProvider, { backend: mockCmsBackend, children:
    React.createElement(ReferenceControl, { field: client, onChange() {}, readOnly: true, value: "cedar-house" })
  }));
  assert.match(html, /border-cms-connection-line bg-cms-connection-surface text-cms-text/);
  assert.match(html, /lucide-lock/);
  // The lock says why, as every read-only value's does.
  assert.match(html, /<span class="sr-only">Set by the site<\/span>/);
  assert.doesNotMatch(html, /role="combobox"|disabled=""/);
});

test("a select's empty choice reads as English", () => {
  assert.equal(choosePrompt("Format"), "Choose a format…");
  assert.equal(choosePrompt("Industry"), "Choose an industry…");
  assert.equal(choosePrompt("Unit"), "Choose a unit…");
  assert.equal(choosePrompt("Hour"), "Choose an hour…");
  assert.equal(choosePrompt("Umbrella brand"), "Choose an umbrella brand…");
  assert.equal(choosePrompt("SEO type"), "Choose an SEO type…");
  assert.equal(choosePrompt("CTA Style"), "Choose a CTA style…");
});

test("only a placeholder choice is muted, not a real empty choice like Don't import", () => {
  const render = (option: { label: string; value: string; placeholder?: boolean }) =>
    renderToStaticMarkup(React.createElement(Select, { onValueChange() {}, options: [option, { label: "Title", value: "title" }], value: "" }));
  assert.match(render({ label: "Choose a format…", placeholder: true, value: "" }), /text-cms-subtle">Choose a format…/);
  assert.doesNotMatch(render({ label: "Don’t import", value: "" }), /text-cms-subtle">Don’t import/);
});

test("a bare select leaves the invalid ring to the cell or frame around it", () => {
  const html = renderToStaticMarkup(React.createElement(Select, { bare: true, onValueChange() {}, options: [{ label: "A", value: "a" }], value: "a" }));
  assert.match(html, /data-invalid:outline-none/);
  assert.doesNotMatch(html, /data-invalid:outline-solid/);
});
