import assert from "node:assert/strict";
import { test } from "node:test";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CmsField } from "../src/cms/types";

// The root test run has no tsconfig, so TSX compiles to classic `React.createElement` calls.
(globalThis as { React?: typeof React }).React = React;
const { FieldControl } = await import("../src/components/editor/field-control");

// Final review N7: FieldControl takes the values it renders (value, live
// value, record id) instead of a whole record its callers had to fabricate.

const noop = () => {};
const handlers = { onAssetUpload: noop, onGalleryItemUpload: noop, onGalleryUpload: noop, onUpdateValue: noop, uploadingField: null };

test("FieldControl renders from value / liveValue / recordId (N7)", () => {
  const slug = { key: "slug", label: "Slug", type: "slug" } as CmsField;
  const html = renderToStaticMarkup(createElement(FieldControl, { ...handlers, field: slug, value: "new-slug", liveValue: "old-slug", recordId: "r1" }));
  assert.ok(html.includes('value="new-slug"'), html);
  assert.ok(html.includes("old-slug"), "the live slug is named when it differs");
  const asset = { key: "attachment", label: "Attachment", type: "asset" } as CmsField;
  const assetHtml = renderToStaticMarkup(createElement(FieldControl, { ...handlers, field: asset, value: "", recordId: "r1" }));
  assert.ok(assetHtml.includes('id="r1-attachment"'), "control ids come from the record id");
});

test("a read-only id field falls back to the record id (N7)", () => {
  const id = { key: "id", label: "ID", type: "readonly" } as CmsField;
  const html = renderToStaticMarkup(createElement(FieldControl, { ...handlers, field: id, value: "", recordId: "rec-42" }));
  assert.ok(html.includes("rec-42"), html);
});

test("a read-only stored customer UUID shows a dash when no verified customer is linked", () => {
  const customerId = { key: "shopCustomerId", label: "Verified customer ID", type: "readonly", storageType: "uuid" } satisfies CmsField;
  const recordId = "order-record-id";
  const empty = renderToStaticMarkup(createElement(FieldControl, { ...handlers, field: customerId, value: "", recordId }));
  assert.match(empty, />—</);
  assert.doesNotMatch(empty, new RegExp(recordId));

  const verified = renderToStaticMarkup(createElement(FieldControl, { ...handlers, field: customerId, value: "verified-customer-id", recordId }));
  assert.match(verified, /verified-customer-id/);
  assert.doesNotMatch(verified, new RegExp(recordId));
});
