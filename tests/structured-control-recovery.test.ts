import assert from "node:assert/strict";
import { test } from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CmsBackendProvider } from "../src/cms/backend-context";
import { mockCmsBackend } from "../src/cms/mock-adapter";
import type { CmsField } from "../src/cms/types";
(globalThis as { React?: typeof React }).React = React;
const { StructuredControl } = await import("../src/components/editor/structured-control");
const { ToastProvider } = await import("../src/components/atoms/toast");

test("malformed composed items render a recovery message instead of crashing the editor", () => {
  for (const multiple of [false, true]) {
    const field: CmsField = { key: "content", label: "Content", type: "object", cardinality: multiple ? "multiple" : "single", fields: [] };
    const value = multiple ? JSON.stringify(["bad-json"]) : "bad-json";
    const html = renderToStaticMarkup(React.createElement(ToastProvider, null, React.createElement(CmsBackendProvider, { backend: mockCmsBackend, children:
      React.createElement(StructuredControl, { field, value, recordId: "legacy", uploadingField: null,
        onUpdateValue: () => assert.fail("render must keep saved content intact"), onAssetUpload() {}, onGalleryUpload() {}, onGalleryItemUpload() {} })
    })));
    assert.match(html, /Item 1 can’t be shown: .* The saved value was kept\./);
  }
});
