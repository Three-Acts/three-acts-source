import assert from "node:assert/strict";
import { test } from "node:test";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CmsField, LinkField } from "../src/cms/types";
import { fieldTypeName } from "../src/components/editor/field-type";

// The root test run has no tsconfig, so TSX compiles to classic `React.createElement` calls.
(globalThis as { React?: typeof React }).React = React;
const { FieldControl } = await import("../src/components/editor/field-control");
const { LinkControl } = await import("../src/components/atoms/link-control");
const { FieldLabel } = await import("../src/components/editor/field-label");

const noop = () => {};
const handlers = { onAssetUpload: noop, onGalleryItemUpload: noop, onGalleryUpload: noop, onUpdateValue: noop, uploadingField: null };
const field = (input: Record<string, unknown>) => ({ key: "f", label: "Name", ...input }) as unknown as CmsField;

test("every field type has the name an editor would use", () => {
  const cases: [Record<string, unknown>, string][] = [
    [{ type: "text" }, "text"],
    [{ type: "textarea" }, "longText"],
    [{ type: "textarea", format: "rich-text" }, "richText"],
    [{ type: "text", format: "tags" }, "tags"],
    [{ type: "textarea", format: "json" }, "code"],
    [{ type: "textarea", format: "json-ld" }, "code"],
    [{ type: "slug" }, "slug"],
    [{ type: "number" }, "number"],
    [{ type: "datetime" }, "date"],
    [{ type: "boolean" }, "toggle"],
    [{ type: "select", options: [] }, "select"],
    [{ type: "link" }, "link"],
    [{ type: "image" }, "image"],
    [{ type: "image-gallery" }, "gallery"],
    [{ type: "video" }, "video"],
    [{ type: "file" }, "file"],
    [{ type: "asset" }, "asset"],
    [{ type: "reference", collectionId: "authors" }, "reference"],
    [{ type: "reference", collectionId: "authors", cardinality: "multiple" }, "reference"],
    [{ type: "text", reference: { collectionId: "authors", valueField: "slug" } }, "reference"],
    [{ type: "object", fields: [] }, "list"],
    [{ type: "object", fields: [], cardinality: "multiple" }, "list"],
    [{ type: "image", cardinality: "multiple" }, "list"],
    // Read-only and calculated fields keep the type of the value they hold.
    [{ type: "number", computed: { kind: "reading-time", from: "body" } }, "number"],
    [{ type: "datetime", readOnly: true }, "date"],
    [{ type: "readonly" }, "text"]
  ];
  for (const [input, expected] of cases) assert.equal(fieldTypeName(field(input)), expected, JSON.stringify(input));
});

test("a field drawn without a CMS item label keeps its plain label", () => {
  const text = field({ type: "text", required: true });
  const html = renderToStaticMarkup(createElement(FieldControl, { ...handlers, field: text, liveValue: "Live", recordId: "r1", value: "Draft" }));
  assert.match(html, /<label[^>]*>Name<span aria-hidden="true" class="text-cms-danger">\*<\/span><\/label>/);
});

test("the item label adds the icon and keeps the name as its text", () => {
  const link = field({ type: "link" });
  const plain = renderToStaticMarkup(createElement(LinkControl, { field: link as LinkField, inputId: "f", isUploading: false, label: createElement(FieldLabel, { field: link }), onChange: noop, onFile: noop, value: "" }));
  assert.match(plain, /<legend[^>]*><svg[^>]*aria-hidden="true"[^>]*>.*?<\/svg>Name<\/legend>/);
});
