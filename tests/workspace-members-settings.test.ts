import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { MembersView } from "@three-acts/authoring/agency";
import { ApiRequestError } from "@three-acts/sdk";
import { createMockAgencyClient, resetMockAgency } from "../src/cms/mock-agency.ts";
import { workspaceRoute, workspaceTabPath } from "../src/cms/workspace-paths.ts";
import {
  agencyAdminsNote,
  isOnlyAdmin,
  lastActiveLabel,
  memberInvitationSentCopy,
  membersSummary,
  noMembersCopy,
  removeMemberCopy
} from "../src/components/dashboard/member-text.ts";
import {
  addressDescription,
  changeAddressCopy,
  changedWorkspaceFields,
  deleteWorkspaceSummary,
  validateWorkspaceSettings,
  workspaceDiscardCopy,
  workspaceSavedCopy,
  workspaceSettingsPatch
} from "../src/components/dashboard/workspace-settings-text.ts";

const refusal = (code: string, status?: number) => (error: unknown) =>
  error instanceof ApiRequestError && error.code === code && (status === undefined || error.status === status);

describe("workspace tab routes", () => {
  it("opens Members and Settings beside the workspace's sites", () => {
    assert.deepEqual(workspaceRoute("/workspaces/cedar-house"), { type: "workspace", workspaceSlug: "cedar-house", tab: "overview" });
    assert.deepEqual(workspaceRoute("/workspaces/cedar-house/members"), { type: "workspace", workspaceSlug: "cedar-house", tab: "members" });
    assert.deepEqual(workspaceRoute("/workspaces/cedar-house/settings/"), { type: "workspace", workspaceSlug: "cedar-house", tab: "settings" });
    assert.equal(workspaceRoute("/workspaces/cedar-house/journal")?.type, "editor");
    const archived = workspaceTabPath("cedar-house", "archived");
    assert.deepEqual(workspaceRoute(archived), { type: "workspace", workspaceSlug: "cedar-house", tab: "archived" });
    assert.equal(workspaceRoute("/workspaces/cedar-house/archived").type, "editor", "a site may be called Archived");
    assert.equal(workspaceRoute(`${archived}/journal`).type, "invalid");
    assert.equal(workspaceRoute("/workspaces/cedar-house/-/other").type, "invalid");
    assert.equal(workspaceRoute("/workspaces/cedar-house/journal/configuration")?.type, "invalid", "a site’s settings live in its editor");
  });

  it("builds each tab's path", () => {
    assert.equal(workspaceTabPath("cedar-house", "overview"), "/workspaces/cedar-house");
    assert.equal(workspaceTabPath("cedar-house", "members"), "/workspaces/cedar-house/members");
    assert.equal(workspaceTabPath("cedar-house", "settings"), "/workspaces/cedar-house/settings");
  });
});

const person = (name: string) => ({ id: `person-${name.toLowerCase().split(" ")[0]}`, name, email: `${name.toLowerCase().split(" ")[0]}@studio.example` });

describe("members wording", () => {
  const workspace = { key: "cedar-house", name: "Cedar House", slug: "cedar-house" };

  it("summarises members and pending invitations", () => {
    assert.equal(membersSummary("Cedar House", undefined), "Cedar House");
    assert.equal(membersSummary("Cedar House", { members: [], invitations: [] }), "Cedar House · No members yet");
    const members = [{}, {}, {}, {}] as MembersView["members"];
    assert.equal(membersSummary("Cedar House", { members, invitations: [{}] as MembersView["invitations"] }), "Cedar House · 4 members, 1 invitation pending");
    assert.equal(membersSummary("Cedar House", { members: members.slice(0, 1), invitations: undefined }), "Cedar House · 1 member");
  });

  it("names the agency admins who can open the workspace anyway", () => {
    const view = { agencyName: "Three Acts Studio", workspace, agencyAdmins: [person("Cameron Cole"), person("Ama Mensah")] } as Pick<MembersView, "agencyAdmins" | "agencyName" | "workspace">;
    assert.equal(agencyAdminsNote(view), "Cameron Cole and Ama Mensah can also open Cedar House as admins at Three Acts Studio.");
    assert.equal(agencyAdminsNote({ ...view, agencyAdmins: [person("Cameron Cole")] }), "Cameron Cole can also open Cedar House as an admin at Three Acts Studio.");
    assert.equal(agencyAdminsNote({ ...view, agencyAdmins: [] }), undefined);
    assert.equal(noMembersCopy(view), "Add people from Cedar House so they can edit their own sites. Cameron Cole and Ama Mensah can already open it as agency admins.");
  });

  it("keeps the only admin from becoming an editor", () => {
    const members = [{ id: "a", role: "admin" }, { id: "b", role: "editor" }] as MembersView["members"];
    assert.equal(isOnlyAdmin({ members }, members[0]), true);
    assert.equal(isOnlyAdmin({ members }, members[1]), false);
    const twoAdmins = [...members, { id: "c", role: "admin" }] as MembersView["members"];
    assert.equal(isOnlyAdmin({ members: twoAdmins }, twoAdmins[0]), false);
  });

  it("says what removing and inviting mean", () => {
    assert.equal(removeMemberCopy(4), "They lose access to its 4 sites straight away. Content they made stays.");
    assert.equal(removeMemberCopy(0), "They lose access to it straight away. Content they made stays.");
    assert.equal(memberInvitationSentCopy("Cedar House", "editor"), "They’ll join Cedar House as an Editor once they accept.");
  });

  it("words last active from minutes to a date", () => {
    const now = Date.parse("2026-12-09T15:00:00");
    const ago = (ms: number) => new Date(now - ms).toISOString();
    assert.equal(lastActiveLabel(undefined, now), "—");
    assert.equal(lastActiveLabel(ago(20_000), now), "Just now");
    assert.equal(lastActiveLabel(ago(5 * 60_000), now), "5 minutes ago");
    assert.equal(lastActiveLabel(ago(2 * 3_600_000), now), "2 hours ago");
    assert.equal(lastActiveLabel(ago(8 * 3_600_000), now), "Today");
    assert.equal(lastActiveLabel(ago(24 * 3_600_000), now), "Yesterday");
    assert.equal(lastActiveLabel(ago(3 * 24 * 3_600_000), now), "3 days ago");
    assert.equal(lastActiveLabel(ago(20 * 24 * 3_600_000), now), "19 Nov");
  });
});

describe("workspace settings form", () => {
  const saved = { name: "Cedar House", slug: "cedar-house" };

  it("sends only what changed, trimmed", () => {
    const draft = { name: " Cedar House ", slug: "cedar-house-group" };
    const changed = changedWorkspaceFields(draft, saved);
    assert.deepEqual(changed, ["slug"]);
    assert.deepEqual(workspaceSettingsPatch(draft, changed), { slug: "cedar-house-group" });
  });

  it("checks the name and address before saving", () => {
    assert.deepEqual(validateWorkspaceSettings(saved), {});
    assert.deepEqual(Object.keys(validateWorkspaceSettings({ name: " ", slug: "Cedar House" })).sort(), ["name", "slug"]);
    assert.equal(validateWorkspaceSettings({ name: "x".repeat(81), slug: "ok" }).name, "Use 80 characters or fewer.");
  });

  it("explains the address, its change and the danger zone", () => {
    assert.equal(addressDescription("", "cedar-house"), "Used in links like /workspaces/cedar-house. Changing it breaks links people have saved.");
    assert.equal(addressDescription("cedar-house-group", "cedar-house"), "Used in links like /workspaces/cedar-house-group. Changing it breaks links people have saved.");
    assert.equal(changeAddressCopy("cedar-house", "cedar"), "Links to /workspaces/cedar-house stop working. People need the new link: /workspaces/cedar.");
    assert.deepEqual(workspaceSavedCopy("Cedar House", "cedar", true), { title: "Settings saved", description: "Cedar House is now at /workspaces/cedar." });
    assert.deepEqual(workspaceSavedCopy("Cedar House", "cedar", false), { title: "Settings saved" });
    assert.match(deleteWorkspaceSummary(4), /^Its 4 sites leave the CMS .* stay with your hosting\.$/);
    assert.match(deleteWorkspaceSummary(1, 2), /^Its 1 site leaves the CMS .* Its 2 archived sites can’t be restored afterwards\.$/);
    assert.equal(deleteWorkspaceSummary(0, 1), "It leaves the CMS and everyone in it loses access. Its 1 archived site can’t be restored afterwards.");
    assert.equal(workspaceDiscardCopy(["slug"]), "Your change to the workspace address will be lost.");
  });
});

describe("members in the mock", () => {
  afterEach(() => resetMockAgency());
  const as = (id: string) => createMockAgencyClient(() => id);

  it("lists client members first and shows invitations only to people who can invite", async () => {
    const view = await as("person-cameron").members("cedar-house");
    assert.deepEqual(view.members.map(({ name }) => name), ["Hannah Reid", "Daniel Okoye", "Lena Fischer", "Tom Becker"]);
    assert.equal(view.invitations?.[0]?.email, "marco@cedarhouse.example");
    const editorView = await as("person-lena").members("cedar-house");
    assert.equal(editorView.invitations, undefined);
  });

  it("refuses to invite a member twice or demote the only admin", async () => {
    const cameron = as("person-cameron");
    await assert.rejects(cameron.inviteMember("cedar-house", { email: "daniel@cedarhouse.example", role: "editor" }), refusal("already_member", 409));
    await assert.rejects(cameron.changeMemberRole("cedar-house", "person-hannah", "editor"), refusal("last_admin", 409));
    const after = await cameron.changeMemberRole("cedar-house", "person-daniel", "admin");
    assert.equal(after?.members.find(({ id }) => id === "person-daniel")?.role, "admin");
  });

  it("only lets workspace admins change settings, and refuses a taken address", async () => {
    await assert.rejects(as("person-lena").updateWorkspace("cedar-house", { name: "Cedar" }), refusal("forbidden", 403));
    await assert.rejects(as("person-hannah").updateWorkspace("cedar-house", { slug: "northline-goods" }), refusal("address_taken", 409));
    const saved = await as("person-hannah").updateWorkspace("cedar-house", { slug: "cedar-house-group" });
    assert.equal(saved.slug, "cedar-house-group");
  });
});
