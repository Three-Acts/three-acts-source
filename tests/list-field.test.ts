import assert from "node:assert/strict";
import { test } from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CmsField, CmsRecordValue } from "../src/cms/types";

// The root test run has no tsconfig, so TSX compiles to classic `React.createElement` calls.
(globalThis as { React?: typeof React }).React = React;
const { CmsBackendProvider } = await import("../src/cms/backend-context");
const { mockCmsBackend } = await import("../src/cms/mock-adapter");
const { ToastProvider } = await import("../src/components/atoms/toast");
const { StructuredControl } = await import("../src/components/editor/structured-control");
const { invalidCell } = await import("../src/components/editor/list-field-model");

const results: CmsField = { key: "results", label: "Results", type: "object", cardinality: "multiple", maxItems: 3, fields: [
  { key: "label", label: "Result label", type: "text", required: true },
  { key: "value", label: "Change (%)", type: "number" },
  { key: "context", label: "Context", type: "textarea" },
  { key: "verified", label: "Verified", type: "boolean" }
] };
const row = (id: string, label: string, verified: boolean) => JSON.stringify({ id, values: { label, value: 38, context: "Up from 1,200", verified } });

function render(field: CmsField, value: CmsRecordValue, extra: { readOnly?: boolean; error?: string } = {}) {
  return renderToStaticMarkup(React.createElement(ToastProvider, null, React.createElement(CmsBackendProvider, { backend: mockCmsBackend, children:
    React.createElement(StructuredControl, { field, value, recordId: "rec", uploadingField: null, ...extra,
      onUpdateValue() {}, onAssetUpload() {}, onGalleryUpload() {}, onGalleryItemUpload() {} })
  })));
}

test("a list of objects is a table: header row, a row per item with handle and remove, and Add with the count", () => {
  const html = render(results, JSON.stringify([row("a", "Online orders", true), row("b", "Wholesale requests", false)]));
  assert.match(html, /role="table" aria-label="Results"|aria-label="Results"[^>]*role="table"/);
  for (const header of ["Result label", "Change \\(%\\)", "Context", "Verified"]) assert.match(html, new RegExp(`role="columnheader"><span class="truncate">${header}</span>`));
  assert.match(html, /aria-label="Drag Results row 2 to reorder"/);
  assert.match(html, /aria-label="Remove Results row 1"/);
  assert.match(html, /aria-label="Result label, row 1"[^>]*value="Online orders"/);
  assert.match(html, /<span class="sr-only">Context, row 2: <\/span>/);
  assert.match(html, /Add item/);
  assert.match(html, />2 of 3</);
  assert.doesNotMatch(html, /maximum reached/);
});

test("at the maximum, Add is off and the count says so", () => {
  const html = render(results, JSON.stringify([row("a", "A", true), row("b", "B", false), row("c", "C", false)]));
  assert.match(html, /<button[^>]*disabled=""[^>]*aria-label="Add item to Results"/);
  assert.match(html, /3 of 3 · maximum reached/);
});

test("read-only drops handles, remove and the footer, and booleans read Yes or No", () => {
  const html = render(results, JSON.stringify([row("a", "Online orders", true), row("b", "Wholesale requests", false)]), { readOnly: true });
  assert.doesNotMatch(html, /to reorder|Remove Results|Add item|<input/);
  assert.match(html, /text-cms-muted">Online orders</);
  assert.match(html, />Yes<.*>No</);
  // Long values still open, read-only, so they can be read in full.
  assert.match(html, /<button[^>]*><span class="sr-only">Context, row 1: <\/span><span class="truncate text-cms-muted">Up from 1,200/);
});

test("the footer sits outside the table, and each cell control is its own field", () => {
  const html = render(results, JSON.stringify([row("a", "A", true), row("b", "B", false)]));
  const table = html.slice(html.indexOf('role="table"'), html.indexOf("Add item"));
  assert.ok(table.lastIndexOf("</div></div></div>") > 0);
  assert.doesNotMatch(html.slice(html.indexOf('role="table"')).split("Add item")[0].split('role="rowgroup"')[1] ?? "", /Add item/);
  const ids = [...html.matchAll(/<input[^>]*\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length, `duplicate control ids: ${ids.join(", ")}`);
  assert.doesNotMatch(html, /aria-labelledby/);
});

test("an item that can't be read is still a row that can be moved or removed", () => {
  const html = render(results, JSON.stringify([row("a", "A", true), "{\"broken\":true}", row("c", "C", false)]));
  assert.equal(html.match(/data-sort-row/g)?.length, 3);
  assert.match(html, /aria-label="Remove Results row 2"/);
  assert.match(html, /Item 2 can’t be shown: .* The saved value was kept\./);
  assert.match(html, /grid-column:span 4 \/ span 4/);
});

test("an empty single object is a list of at most one that says nothing is added yet", () => {
  const testimonial: CmsField = { key: "testimonial", label: "Testimonial", type: "object", fields: [{ key: "name", label: "Name", type: "text" }] };
  const html = render(testimonial, "");
  assert.match(html, /Nothing added yet\./);
  assert.match(html, />0 of 1</);
});

test("a list of single values has no header row", () => {
  const films: CmsField = { key: "films", label: "Project films", type: "video", bucket: "cms-assets", cardinality: "multiple" };
  const html = render(films, JSON.stringify([JSON.stringify({ src: "/f.mp4", fileName: "launch.mp4" })]));
  assert.doesNotMatch(html, /role="columnheader"/);
  assert.match(html, /launch\.mp4/);
  assert.match(html, /1 item/);
});

test("validation messages mark the cell they are about", () => {
  assert.deepEqual(invalidCell(results, "Results, item 2: Change (%) must be a number."), { index: 1, key: "value" });
  assert.deepEqual(invalidCell(results, "Results has an invalid item count."), null);
  const testimonial: CmsField = { key: "testimonial", label: "Testimonial", type: "object", fields: [{ key: "name", label: "Name", type: "text" }, { key: "quote", label: "Quote", type: "textarea" }] };
  assert.deepEqual(invalidCell(testimonial, "Quote is required."), { index: 0, key: "quote" });
  const html = render(results, JSON.stringify([row("a", "A", true), row("b", "", false)]), { error: "Results, item 2: Result label is required." });
  assert.match(html, /aria-invalid="true" aria-label="Result label, row 2"/);
  assert.doesNotMatch(html, /aria-invalid="true" aria-label="Result label, row 1"/);
});
