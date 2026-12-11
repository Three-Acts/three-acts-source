import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { buttonVariants, statusTextVariants } from "../src/components/atoms/styles.ts";

describe("disabled buttons", () => {
  it("look the same whatever the variant, so a Save with nothing to save reads alike on every screen", () => {
    const disabledClasses = (variant: "normal" | "primary" | "danger") =>
      buttonVariants({ variant })
        .split(/\s+/)
        .filter((token) => token.startsWith("disabled:") || token.startsWith("data-disabled:"))
        .sort();
    assert.deepEqual(disabledClasses("primary"), disabledClasses("normal"));
    assert.deepEqual(disabledClasses("danger"), disabledClasses("normal"));
    assert.ok(disabledClasses("primary").includes("disabled:bg-cms-surface"));
  });
});

describe("status colours", () => {
  it("keep drafts in the shared orange", () => {
    assert.match(statusTextVariants({ status: "draft" }), /\btext-cms-draft\b/);
  });
});

describe("danger buttons", () => {
  it("use the deeper danger fill that keeps white text above 4.5:1, not the coral text colour", () => {
    const danger = buttonVariants({ variant: "danger" });
    assert.match(danger, /\bbg-cms-danger-fill\b/);
    assert.doesNotMatch(danger, /\bbg-cms-danger\b(?!-)/);
  });
});

const theme = readFileSync(new URL("../src/theme.css", import.meta.url), "utf8");
const token = (name: string) => theme.match(new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`, "i"))?.[1] ?? "";
function contrast(a: string, b: string) {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

describe("danger colour contrast (WCAG AA)", () => {
  it("keeps white button text at 4.5:1 or more on every danger fill state", () => {
    for (const fill of ["cms-danger-fill", "cms-danger-fill-hover", "cms-danger-fill-press"]) {
      assert.ok(contrast(token("cms-accent-ink"), token(fill)) >= 4.5, `${fill}: ${contrast(token("cms-accent-ink"), token(fill)).toFixed(2)}`);
    }
  });

  it("keeps coral danger text at 4.5:1 or more on the dark surfaces", () => {
    for (const surface of ["cms-bg", "cms-surface", "cms-danger-surface"]) {
      assert.ok(contrast(token("cms-danger"), token(surface)) >= 4.5, surface);
    }
  });
});
