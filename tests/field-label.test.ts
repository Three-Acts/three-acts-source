import assert from "node:assert/strict";
import { test } from "node:test";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CmsField, LinkField } from "../src/cms/types";
import { fieldTypeName } from "../src/components/editor/field-type";
import { changedFields, fieldValueKeys } from "../src/workspace/state";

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
  assert.doesNotMatch(html, /data-field-reset/);
});

test("the item label adds the icon, and only a changed field becomes a button", () => {
  const link = field({ type: "link" });
  const plain = renderToStaticMarkup(createElement(LinkControl, { field: link as LinkField, inputId: "f", isUploading: false, label: createElement(FieldLabel, { field: link }), onChange: noop, onFile: noop, value: "" }));
  assert.match(plain, /<legend[^>]*><svg[^>]*aria-hidden="true"[^>]*>.*?<\/svg>Name<\/legend>/);
  assert.doesNotMatch(plain, /data-field-reset/);

  const text = field({ type: "text", required: true });
  const changed = renderToStaticMarkup(createElement(FieldControl, { ...handlers, field: text, label: createElement(FieldLabel, { field: text, onReset: noop }), recordId: "r1", value: "Draft" }));
  // The required star stays outside the button, so outside its tint.
  assert.match(changed, /<label[^>]*><button[^>]*data-field-reset=""[^>]*><svg.*?<\/svg>Name<\/button><span aria-hidden="true" class="text-cms-danger">\*<\/span><\/label>/);
});

test("changed fields leave out read-only and calculated values and an article's redirect choice", () => {
  const collection = {
    id: "articles",
    fields: [
      field({ key: "title", type: "text" }),
      field({ key: "slug", type: "slug" }),
      field({ key: "previousSlugs", type: "text", format: "json" }),
      field({ key: "body", type: "textarea" }),
      field({ key: "readingTime", type: "number", computed: { kind: "reading-time", from: "body" } }),
      field({ key: "syncedAt", type: "datetime", readOnly: true })
    ]
  };
  const record = {
    id: "r1", publishStatus: "draft" as const, createdAt: "", modifiedAt: "",
    values: { title: "Same", slug: "new", previousSlugs: '["old"]', body: "Draft", readingTime: 2, syncedAt: "b" },
    liveValues: { title: "Same", slug: "old", previousSlugs: null, body: "Live", readingTime: 1, syncedAt: "a" }
  };
  assert.equal(changedFields(collection, record).length, 2);
  assert.equal(changedFields(collection, { ...record, liveValues: null }).length, 0);
  // Added after the item was published: a save fills in "off" and 0, which nobody changed.
  const added = { id: "services", fields: [field({ key: "featured", type: "boolean" }), field({ key: "weeks", type: "number" }), field({ key: "tags", type: "text", cardinality: "multiple" })] };
  assert.equal(changedFields(added, { ...record, values: { featured: false, weeks: 0, tags: "[]" }, liveValues: {} }).length, 0);
  assert.equal(changedFields(added, { ...record, values: { featured: true, weeks: 0, tags: "[]" }, liveValues: {} }).length, 1);
  assert.deepEqual(fieldValueKeys("articles", "slug"), ["slug", "previousSlugs"]);
  assert.deepEqual(fieldValueKeys("services", "slug"), ["slug"]);
});
