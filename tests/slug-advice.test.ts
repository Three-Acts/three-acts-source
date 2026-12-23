import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cleanSlug, slugProblem } from "../src/workspace/slug.ts";

const PUBLISHABLE = ["", "my-post", "hello world", "a,b", "l’amour", "हिन्दी", "ภาษาไทย", "คำ", "v1.2", ".hidden", "été", "a".repeat(255)];

describe("slug advice", () => {
  it("says nothing about a slug the API publishes, and leaves an empty one to the required check", () => {
    for (const slug of PUBLISHABLE) assert.equal(slugProblem(slug), null, slug);
  });

  it("names what stops a slug being published", () => {
    const cases = [["2024/my-post", "“/”"], ["a\\b", "“\\”"], ["what?now", "“?”"], ["c#", "“#”"], ["100%", "“%”"], ["a\tb", "a line break or tab"],
      [".", "“.” or “..”"], ["..", "“.” or “..”"], ["é".repeat(128), "too long"]];
    for (const [slug, named] of cases) assert.ok(slugProblem(slug)?.includes(named), `${slug}: ${slugProblem(slug)}`);
  });

  it("leaves a live slug that builds alone until it changes", () => {
    assert.equal(slugProblem("what?now", "what?now"), null);
    assert.equal(slugProblem("/about", "/about"), null);
    assert.ok(slugProblem("what?next", "what?now"));
    assert.ok(slugProblem("a/b", "a/b"), "a slug that stops the site building is named even when live");
  });

  it("suggests a usable slug without altering words in any script", () => {
    for (const word of ["हिन्दी", "ภาษาไทย", "คำ", "été"]) assert.equal(cleanSlug(word), word);
    const cases = [["2024/my post", "2024-my-post"], ["What Now?", "what-now"], ["हिन्दी/ภาษาไทย", "हिन्दी-ภาษาไทย"], ["..", ""], ["/", ""]];
    for (const [slug, cleaned] of cases) assert.equal(cleanSlug(slug), cleaned, slug);
  });
});
