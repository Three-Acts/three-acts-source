import assert from "node:assert/strict";
import { test } from "node:test";
import { versionActor, versionDay, versionEvent } from "../src/lib/published-versions.ts";

const day = "2026-12-13T10:00:00.000Z";

test("each version says how it was made", () => {
  const events = ["production", "staging", "scheduled", "automatic"] as const;
  assert.deepEqual(events.map((event) => versionEvent({ event, restoredFrom: null })), [
    "Published to production", "Published to staging", "Scheduled publish", "Automatic publish"
  ]);
  assert.match(versionDay(day), /^Dec 13, 2026, \d{1,2}:00\s?[AP]M$/);
  assert.equal(versionEvent({ event: "restored", restoredFrom: day }), `Restored from ${versionDay(day)}`);
  assert.equal(versionEvent({ event: "restored", restoredFrom: null }), "Restored");
});

test("a version names who published it, and Source for an automatic one", () => {
  const people = { members: [{ id: "hannah", name: "Hannah Reid" }], agencyAdmins: [{ id: "cameron", name: "Cameron Cole" }] } as never;
  assert.equal(versionActor({ actor: "hannah", event: "staging" }, people), "Hannah Reid");
  assert.equal(versionActor({ actor: "cameron", event: "production" }, people), "Cameron Cole");
  assert.equal(versionActor({ actor: null, event: "automatic" }, people), "Source");
  assert.equal(versionActor({ actor: "left", event: "production" }, people), "Former member");
  assert.equal(versionActor({ actor: "hannah", event: "staging" }, undefined), "", "nobody is guessed before people load");
});
