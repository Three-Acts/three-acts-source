import assert from "node:assert/strict";
import { test } from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReferenceField } from "../src/cms/types";

// The root test run has no tsconfig, so TSX compiles to classic `React.createElement` calls.
(globalThis as { React?: typeof React }).React = React;
const { CmsBackendProvider } = await import("../src/cms/backend-context");
const { mockCmsBackend } = await import("../src/cms/mock-adapter");
const { ToastProvider } = await import("../src/components/atoms/toast");
const { MultiReferenceControl } = await import("../src/components/editor/multi-reference-control");

const services: ReferenceField = { key: "services", label: "Services", type: "reference", collectionId: "services", cardinality: "multiple", maxItems: 4 };

function render(value: string, extra: { readOnly?: boolean } = {}) {
  return renderToStaticMarkup(React.createElement(ToastProvider, null, React.createElement(CmsBackendProvider, { backend: mockCmsBackend, children:
    React.createElement(MultiReferenceControl, { field: services, value, onChange() {}, ...extra })
  })));
}

test("references are one purple list: a row per record with handle and remove, and Add with the count", () => {
  const html = render(JSON.stringify(["brand", "web"]));
  assert.match(html, /role="table"[^>]*aria-label="Services"|aria-label="Services"[^>]*role="table"/);
  assert.match(html, /border-cms-connection-line bg-cms-connection-surface/);
  assert.doesNotMatch(html, /role="columnheader"><span/);
  assert.equal(html.match(/data-sort-row/g)?.length, 2);
  assert.equal(html.match(/to reorder"/g)?.length, 2);
  assert.equal(html.match(/aria-label="Remove /g)?.length, 2);
  assert.match(html, /text-cms-connection/);
  assert.match(html, /Add service/);
  assert.match(html, />2 of 4</);
  // Before titles load, rows are named by position, not by raw IDs.
  assert.match(html, /aria-label="Drag Services item 2 to reorder"/);
  assert.match(html, /aria-label="Remove Services item 1"/);
});

test("a record linked twice is two rows", () => {
  const errors: unknown[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => { errors.push(args.join(" ")); };
  try {
    const html = render(JSON.stringify(["brand", "brand"]));
    assert.equal(html.match(/data-sort-row/g)?.length, 2);
  } finally {
    console.error = original;
  }
  assert.deepEqual(errors.filter((message) => /same key/i.test(String(message))), []);
});

test("at the maximum, Add is off and the count says so", () => {
  const html = render(JSON.stringify(["a", "b", "c", "d"]));
  assert.match(html, /<button[^>]*disabled=""[^>]*>.*?Add service/);
  assert.match(html, /4 of 4 · maximum reached/);
});

test("empty says nothing is added yet, with Add and the count", () => {
  const html = render("[]");
  assert.match(html, /Nothing added yet\./);
  assert.match(html, />0 of 4</);
});

test("read-only drops handles, remove and the footer", () => {
  const html = render(JSON.stringify(["brand", "web"]), { readOnly: true });
  assert.equal(html.match(/data-sort-row/g)?.length, 2);
  assert.doesNotMatch(html, /to reorder|aria-label="Remove |Add service| of 4/);
});

test("a saved value that isn't a list of IDs is kept and explained", () => {
  const html = render(JSON.stringify([1, 2]));
  assert.match(html, /role="alert">Saved references must be a list of item IDs\. The saved value was kept\./);
  assert.doesNotMatch(html, /Add service/);
});
