import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cleanSlug, slugProblem } from "../src/workspace/slug.ts";

describe("slug advice", () => {
  it("accepts one address segment, in any script, and leaves an empty slug to the required check", () => {
    for (const slug of ["", "my-post", "v1.2", "a_b~c", "été", "日本"]) assert.equal(slugProblem(slug), null, slug);
  });

  it("names the character that stops a slug being published and offers a usable one", () => {
    const cases = [["2024/my-post", "“/”", "2024-my-post"], ["what?now", "“?”", "what-now"], ["My New Slug", "a space", "my-new-slug"],
      ["..", "start with a dot", ""], [".hidden", "start with a dot", "hidden"], ["日本/東京", "“/”", "日本-東京"]];
    for (const [slug, named, cleaned] of cases) {
      assert.ok(slugProblem(slug)?.includes(named), `${slug}: ${slugProblem(slug)}`);
      assert.equal(cleanSlug(slug), cleaned, slug);
    }
  });
});
