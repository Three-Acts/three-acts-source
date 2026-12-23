import assert from "node:assert/strict";
import { test } from "node:test";
import { inSentence, recordNoun } from "../src/lib/format.ts";

test("a collection’s name keeps its capitals where they are letters, not a sentence start", () => {
  assert.equal(inSentence("Article categories"), "article categories");
  assert.equal(inSentence("FAQs"), "FAQs");
  assert.equal(inSentence("SEO Pages"), "SEO pages");
  assert.equal(recordNoun({ id: "faqs", label: "FAQs" }, 2), "FAQs");
  assert.equal(recordNoun({ id: "faqs", label: "FAQs" }, 1), "FAQ");
});
