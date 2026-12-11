// Imports only modules without runtime barrel dependencies, so this file also
// runs under plain `node --test` (type stripping), not just `tsx --test`.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PublishStatus } from "../src/cms/types.ts";
import {
  LIVE_MARKER_HINT,
  showsLiveMarker,
  statusDescriptions,
  statusGlyphs,
  statusLabels,
  statusSummary,
  toneGlyphs
} from "../src/components/atoms/status-meta.ts";

const statuses: PublishStatus[] = ["published", "draft", "queued_to_publish", "not_published"];

describe("publish status display", () => {
  it("keeps the product's own status labels", () => {
    assert.deepEqual(statusLabels, {
      published: "Published",
      draft: "Draft",
      queued_to_publish: "Queued to publish",
      not_published: "Unpublished"
    });
  });

  it("says what each status means for the live site", () => {
    assert.equal(statusDescriptions.draft, "Edited, not yet queued; any live version stays on the site");
    assert.equal(statusDescriptions.not_published, "Not on the site");
    for (const status of statuses) assert.ok(statusDescriptions[status].length > 0, status);
  });

  it("gives every status its own glyph, so shape carries it without colour (forced colors)", () => {
    assert.equal(new Set(statuses.map((status) => statusGlyphs[status])).size, statuses.length);
    assert.equal(new Set(Object.values(toneGlyphs)).size, Object.keys(toneGlyphs).length);
  });

  it("marks only drafts and queued changes that sit over a live version", () => {
    assert.equal(showsLiveMarker("draft", true), true);
    assert.equal(showsLiveMarker("queued_to_publish", true), true);
    assert.equal(showsLiveMarker("draft", false), false);
    assert.equal(showsLiveMarker("queued_to_publish", undefined), false);
    assert.equal(showsLiveMarker("published", true), false);
    assert.equal(showsLiveMarker("not_published", true), false);
    assert.match(LIVE_MARKER_HINT, /aren't live until published/);
  });

  it("spells the live version out for compact lists' tooltips and descriptions", () => {
    assert.equal(statusSummary("draft", true), "Draft, live version on the site");
    assert.equal(statusSummary("draft", false), "Draft");
    assert.equal(statusSummary("published", true), "Published");
  });
});
