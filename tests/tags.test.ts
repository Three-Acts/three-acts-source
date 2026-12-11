import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addTags, parseTags, serializeTags } from "../src/lib/tags";

describe("tags stored as comma-separated text", () => {
  it("parses stored and pasted values, trimming and dropping blanks", () => {
    assert.deepEqual(parseTags("styling, care,sustainability ,, "), ["styling", "care", "sustainability"]);
    assert.deepEqual(parseTags("a\nb, c"), ["a", "b", "c"]);
    assert.deepEqual(parseTags(""), []);
  });

  it("stores tags the way the seed does: comma and space", () => {
    assert.equal(serializeTags(["a", "b", "c"]), "a, b, c");
    assert.equal(serializeTags(parseTags("cms, registry, products")), "cms, registry, products");
  });

  it("adds new tags and skips case-insensitive duplicates, including within one paste", () => {
    assert.deepEqual(addTags(["Care"], ["care", " New ", "", "new", "Other"]), { tags: ["Care", "New", "Other"], added: ["New", "Other"], duplicates: ["care", "new"] });
  });
});
