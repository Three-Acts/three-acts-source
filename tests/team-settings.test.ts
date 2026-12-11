import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { AgencySettingsView, TeamView } from "@three-acts/authoring/agency";
import { ApiRequestError } from "@three-acts/sdk";
import { createMockAgencyClient, resetMockAgency } from "../src/cms/mock-agency.ts";
import { invitationToken, workspaceRoute } from "../src/cms/workspace-paths.ts";
import {
  changedFields,
  discardCopy,
  fieldsNeedFixing,
  settingsDraft,
  settingsPatch,
  validateSettings
} from "../src/components/dashboard/settings-text.ts";
import {
  accessSavedTitle,
  invitationSentCopy,
  invitationWorkspaces,
  removeTeammateCopy,
  roleChangedCopy,
  teammateWorkspaces,
  teamSummary
} from "../src/components/dashboard/team-text.ts";
import { emailInitials } from "../src/lib/format.ts";

const saved: AgencySettingsView = {
  name: "Three Acts Studio",
  replyTo: "hello@studio.example",
  teamDomains: ["studio.example"],
  clientsCanInvite: true
};

describe("agency routes", () => {
  it("opens Team and Settings at the root, with or without a trailing slash", () => {
    assert.deepEqual(workspaceRoute("/team"), { type: "team" });
    assert.deepEqual(workspaceRoute("/settings/"), { type: "settings" });
    assert.deepEqual(workspaceRoute("/teams"), { type: "invalid" });
  });

  it("reads an invitation token from the fragment only on /invitations", () => {
    assert.equal(invitationToken({ pathname: "/invitations", hash: "#inv-priya.sample-priya" }), "inv-priya.sample-priya");
    assert.equal(invitationToken({ pathname: "/invitations/", hash: "#inv%2Dpriya.x" }), "inv-priya.x");
    assert.equal(invitationToken({ pathname: "/invitations", hash: "" }), "");
    assert.equal(invitationToken({ pathname: "/invitations", hash: "#%E0%A4%A" }), "");
    assert.equal(invitationToken({ pathname: "/workspaces", hash: "#inv-priya.sample-priya" }), undefined);
  });
});

describe("team wording", () => {
  const people = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `person-${index}` })) as TeamView["people"];

  it("summarises the team under its heading", () => {
    assert.equal(teamSummary("Three Acts Studio", undefined), "Three Acts Studio");
    assert.equal(teamSummary("Three Acts Studio", { people: people(1), invitations: [] } as unknown as TeamView), "Three Acts Studio · Just you");
    assert.equal(
      teamSummary("Three Acts Studio", { people: people(4), invitations: [{}] } as unknown as TeamView),
      "Three Acts Studio · 4 people, 1 invitation pending"
    );
    assert.equal(teamSummary("Three Acts Studio", { people: people(1), invitations: [{}, {}] } as unknown as TeamView), "Three Acts Studio · 1 person, 2 invitations pending");
  });

  it("counts workspaces for people and invitations", () => {
    assert.equal(teammateWorkspaces({ workspaces: "all" }), "All workspaces");
    assert.equal(teammateWorkspaces({ workspaces: { count: 1 } } as never), "1 workspace");
    assert.equal(invitationWorkspaces({ role: "admin" }), "All workspaces");
    assert.equal(invitationWorkspaces({ role: "editor", workspaceKeys: [] }), "0 workspaces");
  });

  it("says what removing someone takes away", () => {
    assert.equal(removeTeammateCopy({ workspaces: "all" }), "They lose access to every workspace straight away. Anything they made stays.");
    assert.equal(removeTeammateCopy({ workspaces: { count: 2 } } as never), "They lose access to their 2 workspaces straight away. Anything they made stays.");
    assert.equal(removeTeammateCopy({ workspaces: { count: 0 } } as never), "They lose access to the team straight away. Anything they made stays.");
  });

  it("explains a role change, saved access and a sent invitation", () => {
    assert.equal(roleChangedCopy("Tom Becker", "admin", 2).title, "Tom Becker is now an admin");
    assert.match(roleChangedCopy("Sofia Marin", "editor", 2).description, /keep the 2 workspaces/);
    assert.match(roleChangedCopy("Sofia Marin", "editor", 0).description, /^Choose the workspaces/);
    assert.equal(accessSavedTitle("Sofia Marin", 1), "Sofia Marin can open 1 workspace");
    assert.equal(accessSavedTitle("Sofia Marin", 0), "Sofia Marin can’t open any workspaces");
    assert.equal(invitationSentCopy("editor", ["Cedar House", "Rivet Works"]), "They can open Cedar House and Rivet Works once they accept.");
    assert.match(invitationSentCopy("editor", []), /no workspaces/);
  });
});

describe("settings form", () => {
  it("starts from what's saved with nothing changed", () => {
    const draft = settingsDraft(saved);
    assert.deepEqual(draft, { name: "Three Acts Studio", replyTo: "hello@studio.example", teamDomains: "studio.example", clientsCanInvite: true });
    assert.deepEqual(changedFields(draft, saved), []);
  });

  it("ignores whitespace, case and @ on domains when deciding what changed", () => {
    const draft = { ...settingsDraft(saved), name: " Three Acts Studio ", replyTo: "HELLO@studio.example", teamDomains: "@Studio.example" };
    assert.deepEqual(changedFields(draft, saved), []);
  });

  it("sends only the fields that changed", () => {
    const draft = { ...settingsDraft(saved), name: "Three Acts", teamDomains: "studio.example, @Partner.example", clientsCanInvite: false };
    const changed = changedFields(draft, saved);
    assert.deepEqual(changed, ["name", "teamDomains", "clientsCanInvite"]);
    assert.deepEqual(settingsPatch(draft, changed), { name: "Three Acts", teamDomains: ["studio.example", "partner.example"], clientsCanInvite: false });
  });

  it("checks each field before saving", () => {
    assert.deepEqual(validateSettings(settingsDraft(saved)), {});
    const errors = validateSettings({ name: " ", replyTo: "team@studio", teamDomains: "studio", clientsCanInvite: true });
    assert.equal(errors.name, "Enter a name for the agency.");
    assert.equal(errors.replyTo, "Enter a full email address, like team@studio.example.");
    assert.match(errors.teamDomains ?? "", /isn’t a domain/);
    assert.deepEqual(validateSettings({ ...settingsDraft(saved), replyTo: "", teamDomains: "" }), {});
  });

  it("words the status line and the discard dialog", () => {
    assert.equal(fieldsNeedFixing(1), "1 field needs fixing");
    assert.equal(fieldsNeedFixing(3), "3 fields need fixing");
    assert.equal(discardCopy(["replyTo"]), "Your change to the reply-to email will be lost.");
    assert.equal(discardCopy(["name", "teamDomains"]), "Your changes to the agency name and the team email domains will be lost.");
    assert.equal(discardCopy(["name", "replyTo", "clientsCanInvite"]), "Your 3 changes will be lost.");
  });
});

describe("email initials", () => {
  it("uses the start of the address, or each dotted part", () => {
    assert.equal(emailInitials("priya@studio.example"), "PR");
    assert.equal(emailInitials("cameron.cole@studio.example"), "CC");
    assert.equal(emailInitials("@studio.example"), "?");
  });
});

describe("accepting an invitation in the mock", () => {
  afterEach(() => resetMockAgency());
  const signedOut = createMockAgencyClient(() => null);

  it("previews the sample team invitation, accepts it once, then refuses the link", async () => {
    const preview = await signedOut.previewInvitation("inv-priya.sample-priya");
    assert.equal(preview.email, "priya@studio.example");
    assert.equal(preview.kind, "team");
    assert.equal(preview.account, "new");

    await assert.rejects(signedOut.acceptInvitation("inv-priya.sample-priya", { name: "Priya Shah", password: "short" }), (error) =>
      error instanceof ApiRequestError && error.status === 422 && (error.details as { field?: string }).field === "password");

    const session = await signedOut.acceptInvitation("inv-priya.sample-priya", { name: "Priya Shah", password: "mock-password" });
    assert.equal(session.user.email, "priya@studio.example");
    assert.equal(session.user.name, "Priya Shah");

    await assert.rejects(signedOut.previewInvitation("inv-priya.sample-priya"), (error) => error instanceof ApiRequestError && error.status === 404);
  });

  it("refuses a link whose secret doesn't match", async () => {
    await assert.rejects(signedOut.previewInvitation("inv-priya.wrong"), (error) => error instanceof ApiRequestError && error.code === "invitation_not_found");
  });
});
