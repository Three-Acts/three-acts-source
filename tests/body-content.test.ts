import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// The root test run has no tsconfig, so TSX compiles to classic `React.createElement` calls.
(globalThis as { React?: typeof React }).React = React;
import { BodyContent } from "../src/components/rich-text/body-content";

describe("CMS body preview", () => {
  it("renders the same AST as the site, nested under the page heading", () => {
    const html = renderToStaticMarkup(createElement(BodyContent, { body: "## Two\n\n### Three\n\n**b** *i* `c` [l](/shop/k)\n\n> q", headingLevel: 4 }));
    for (const fragment of ['<h4 class="cms-prose-h2">Two</h4>', '<h5 class="cms-prose-h3">Three</h5>', "<strong>b</strong>", "<em>i</em>", "<code>c</code>", '<span class="cms-prose-link">l<span class="sr-only"> (link to /shop/k)</span></span>', "<blockquote><p>q</p></blockquote>"]) {
      assert.ok(html.includes(fragment), `missing ${fragment} in ${html}`);
    }
  });

  it("keeps HTML as text and never makes unsafe links", () => {
    const html = renderToStaticMarkup(createElement(BodyContent, { body: "<script>alert(1)</script> [x](javascript:alert(1))" }));
    assert.ok(html.includes("&lt;script&gt;"));
    assert.ok(!html.includes("javascript:"));
    assert.ok(!html.includes("cms-prose-link"));
  });

  it("shows the empty state for an empty body", () => {
    assert.equal(renderToStaticMarkup(createElement(BodyContent, { body: "  \n", empty: "Nothing yet" })), '<div class="cms-prose text-cms-subtle">Nothing yet</div>');
  });
});
