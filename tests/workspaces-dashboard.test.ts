import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { NotificationView } from "@three-acts/authoring/agency";
import { ApiRequestError } from "@three-acts/sdk";
import { MOCK_FAIL_KEY, createMockAgencyClient, resetMockAgency } from "../src/cms/mock-agency.ts";
import { fieldRefusal } from "../src/components/dashboard/dialog-errors.ts";
import { notificationText, relativeTime } from "../src/components/dashboard/notification-text.ts";
import { initials, websiteHost } from "../src/lib/format.ts";

const notification = (overrides: Partial<NotificationView>): NotificationView => ({
  id: "activity-1",
  at: "2026-12-09T10:00:00.000Z",
  kind: "site_published",
  actor: { id: "person-daniel", name: "Daniel Okoye", email: "daniel@cedarhouse.example" },
  workspace: { key: "cedar-house", slug: "cedar-house", name: "Cedar House" },
  site: { slug: "journal", name: "Journal" },
  aboutYou: false,
  unread: true,
  ...overrides
});

describe("notification sentences", () => {
  it("says what happened, and to whom", () => {
    assert.equal(notificationText(notification({})), "Daniel Okoye published Journal in Cedar House");
    assert.equal(notificationText(notification({ kind: "site_added", site: { slug: "careers", name: "Careers" } })), "Daniel Okoye added the site Careers to Cedar House");
    assert.equal(notificationText(notification({ kind: "invitation_accepted", aboutYou: true })), "Daniel Okoye accepted your invitation to Cedar House");
    assert.equal(notificationText(notification({ kind: "invitation_accepted" })), "Daniel Okoye joined Cedar House");
    assert.equal(notificationText(notification({ kind: "workspace_access_granted", aboutYou: true })), "Daniel Okoye added you to Cedar House");
  });

  it("still reads when the site has since been removed", () => {
    assert.equal(notificationText(notification({ site: undefined })), "Daniel Okoye published a site in Cedar House");
  });
});

describe("relative times", () => {
  const now = Date.parse("2026-12-09T12:00:00.000Z");
  const ago = (ms: number) => new Date(now - ms).toISOString();

  it("steps from minutes to days, then shows the date", () => {
    assert.equal(relativeTime(ago(30_000), now), "Just now");
    assert.equal(relativeTime(ago(2 * 60_000), now), "2 min ago");
    assert.equal(relativeTime(ago(60 * 60_000), now), "1 hr ago");
    assert.equal(relativeTime(ago(25 * 60 * 60_000), now), "Yesterday");
    assert.equal(relativeTime(ago(3 * 24 * 60 * 60_000), now), "3 days ago");
    assert.equal(relativeTime("2026-11-20T12:00:00.000Z", now), "20 Nov");
  });

  it("treats a clock ahead of ours as just now", () => {
    assert.equal(relativeTime(ago(-60_000), now), "Just now");
  });
});

describe("avatar initials", () => {
  it("takes the first and last words, skipping symbols", () => {
    assert.equal(initials("Cameron Cole"), "CC");
    assert.equal(initials("Harbour & Co"), "HC");
    assert.equal(initials("Rivet Works Studio"), "RS");
    assert.equal(initials("cedar"), "C");
    assert.equal(initials("  "), "?");
  });
});

describe("dialog refusals", () => {
  it("puts field refusals under the field and leaves the rest to a toast", () => {
    assert.deepEqual(fieldRefusal(new ApiRequestError("api", "address_taken", "Taken.", 409, { field: "slug" })), { field: "slug", code: "address_taken", message: "Taken." });
    assert.equal(fieldRefusal(new ApiRequestError("api", "forbidden", "No.", 403, { field: "slug" })), undefined);
    assert.equal(fieldRefusal(new ApiRequestError("network", "network_error", "Offline.")), undefined);
    assert.equal(fieldRefusal(new Error("boom")), undefined);
  });
});

describe("website hosts", () => {
  it("shows the host without www, or the text as given", () => {
    assert.equal(websiteHost("https://www.cedarhouse.example/journal"), "cedarhouse.example");
    assert.equal(websiteHost("not a url"), "not a url");
  });
});

describe("mock agency", () => {
  const stored = new Map<string, string>();
  const sessionStorage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key)
  };
  const owner = createMockAgencyClient(() => "person-cameron");

  afterEach(() => {
    stored.clear();
    Reflect.deleteProperty(globalThis, "window");
    resetMockAgency();
  });

  it("returns the workspace it just created", async () => {
    const created = await owner.createWorkspace({ name: "Harbour & Co", slug: "harbour-co" });
    assert.equal(created.slug, "harbour-co");
    assert.equal(created.name, "Harbour & Co");
  });

  it("fails the methods named in the failure switch like a dropped connection", async () => {
    Object.assign(globalThis, { window: { sessionStorage } });
    sessionStorage.setItem(MOCK_FAIL_KEY, "workspaces, createWorkspace");
    await assert.rejects(owner.workspaces(), (error) => error instanceof ApiRequestError && error.code === "network_error");
    await assert.rejects(owner.createWorkspace({ name: "Lantern Lane", slug: "lantern-lane" }), (error) => error instanceof ApiRequestError && error.kind === "network");
    assert.ok((await owner.me()).capabilities.manageWorkspaces);
  });
});
