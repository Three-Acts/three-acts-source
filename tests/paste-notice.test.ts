import assert from "node:assert/strict";
import { test } from "node:test";
import { pasteNotice } from "../src/components/rich-text/paste.ts";

test("a paste says what the body can’t hold", () => {
  for (const html of ["<p><s>R500</s> R300</p>", "<del>old</del>", "<strike>old</strike>", '<span style="color:red;text-decoration:line-through">old</span>', '<span style="text-decoration-line: line-through">old</span>']) {
    assert.equal(pasteNotice(html), "Struck-through text is now ordinary text. Check it, or delete it.");
  }
  assert.equal(pasteNotice('<a href="tel:+27215550100">Call</a>'), "Phone links can’t go in the body, so only their text was kept.");
  assert.equal(pasteNotice('<s>a</s><a href=\'tel:1\'>b</a>'), "Struck-through text is now ordinary text. Check it, or delete it. Phone links can’t go in the body, so only their text was kept.");
  for (const html of ['<p>Plain <strong>bold</strong> <a href="https://example.com/tel:">site</a></p>', "<span>strike a deal</span>", '<span style="text-decoration: underline">x</span>']) {
    assert.equal(pasteNotice(html), "");
  }
});
