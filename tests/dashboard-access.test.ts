import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiRequestError } from "@three-acts/sdk";
import { directoryView, meView } from "@three-acts/authoring/agency";
import { sampleAgency, SAMPLE_PEOPLE } from "@three-acts/authoring/agency/sample";
import { createRestAgencyClient } from "../src/cms/agency-client.ts";
import { observeDashboardRefusals, suspendManagement } from "../src/cms/dashboard-access.ts";
import { invitationSummary } from "../src/components/dashboard/team-text.ts";
import { CmsError, collectionRegistry, type CmsDataAdapter, type CmsRecord, type CmsStorageAdapter } from "@three-acts/authoring/cms";
import { createWorkspaceController } from "../src/workspace/controller";
import { removeOperationalCollections } from "../src/workspace/collections";
import { setEditorLocked } from "../src/auth/editor-lock";

test("only usable links count as pending, including staff invitations a client cannot resend", () => {
  const invitation = {
    id: "inv", email: "pat@studio.example", role: "editor" as const,
    sentAt: "2026-12-01", expiresAt: "2026-12-15", expired: false
  };
  assert.deepEqual(invitationSummary([
    { ...invitation, canResend: false },
    { ...invitation, blocked: "domain_reserved", expired: true },
    { ...invitation, blocked: "domain_not_allowed" },
    { ...invitation, expired: true }
  ]), ["1 invitation pending", "2 invitations blocked", "1 invitation expired"]);
});

test("dashboard observes permission and withdrawn-link errors without replaying the operation", async () => {
  let calls = 0;
  let refreshes = 0;
  let refusal: ApiRequestError;
  const agency = createRestAgencyClient(async () => {
    calls++;
    throw refusal;
  });
  const watched = observeDashboardRefusals(agency, () => { refreshes++; });

  refusal = new ApiRequestError("api", "forbidden", "Ask an admin.", 403);
  await assert.rejects(watched.removeMember("cedar-house", "someone"), (error) => error === refusal);
  refusal = new ApiRequestError("api", "not_found", "This link is gone.", 404);
  await assert.rejects(watched.resendInvitation("invite-1"));
  refusal = new ApiRequestError("api", "invitation_withdrawn", "Ask the agency.", 410);
  await assert.rejects(watched.invitationLink("invite-2"));
  assert.equal(refreshes, 3);

  for (const status of [401, 409, 422, 429, 503]) {
    refusal = new ApiRequestError("api", "other", "Other refusal.", status);
    await assert.rejects(watched.removeTeammate("someone"));
  }
  assert.equal(refreshes, 3);
  assert.equal(calls, 8);

  refusal = new ApiRequestError("api", "forbidden", "Ask an admin.", 403);
  await assert.rejects(watched.siteContent.schema("cedar-house", "shop"), (error) => error === refusal);
  assert.equal(refreshes, 4);
  refusal = new ApiRequestError("api", "feature_disabled", "This site keeps its own database.", 404);
  await assert.rejects(watched.siteContent.usage("cedar-house", "shop"));
  assert.equal(refreshes, 4, "a missing feature is not lost access");
});

test("failed verification retains readable workspaces without mutation rights or changes to the original response", () => {
  const doc = sampleAgency();
  const viewer = SAMPLE_PEOPLE.cameron.id;
  const me = meView(doc, viewer);
  // The pinned package predates `manageCollections`.
  const workspaces = directoryView(doc, viewer).map((workspace) => ({ ...workspace, capabilities: { ...workspace.capabilities, manageCollections: true } }));
  const next = suspendManagement({ status: "ready", me, workspaces });
  assert.ok(next.status === "ready" && next.me);
  assert.deepEqual(next.me.capabilities, {
    viewTeam: true, viewSettings: true, editSettings: false, manageTeam: false, manageWorkspaces: false, transferOwnership: false
  });
  assert.deepEqual(next.workspaces.map(({ key }) => key), workspaces.map(({ key }) => key));
  for (const { capabilities } of next.workspaces) {
    assert.deepEqual(capabilities, {
      open: true, manageCollections: false, manageSites: false, manageMembers: false, invite: false, editSettings: false, delete: false
    });
  }
  assert.equal(workspaces[0].capabilities.invite, true);
  assert.equal(me.capabilities.manageTeam, true);
});

const summary = (id: string) => ({ ...collectionRegistry.find((item) => item.id === id)!, count: 1, queuedCount: 0 });
const row: CmsRecord = {
  id: "private", values: { name: "Cached details" }, createdAt: "2026-12-01", modifiedAt: "2026-12-02", publishStatus: "not_published"
};

function activeWorkspace(id: string, listRecords?: CmsDataAdapter["listRecords"]) {
  const article = summary("articles");
  const data = { async listCollections() { return [article]; }, listRecords } as CmsDataAdapter;
  const controller = createWorkspaceController({ data, storage: {} as CmsStorageAdapter });
  controller.store.set((state) => ({
    ...state,
    collections: { activeId: id, items: [article, summary("orders"), summary("customers"), summary("discount-codes")], isLoading: false },
    list: { ...state.list, records: [row], selectionMode: true, selectedIds: new Set([row.id]) },
    session: { ...state.session, selectedId: row.id, draft: row, lastSaved: { ...row, values: { name: "Previous" } } }
  }));
  return controller;
}

test("a denied operational export rechecks access, purges cached data and exits the private collection", async () => {
  for (const id of ["orders", "customers", "discount-codes"]) {
    const calls: string[] = [];
    const { actions, store } = activeWorkspace(id, async (collection, options) => {
      calls.push(collection + "/" + options?.purpose);
      throw new CmsError("forbidden", "Ask a site administrator.");
    });
    actions.list.exportRecords([row]);
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.deepEqual(calls, [id + "/export"]);
    assert.equal(store.get().collections.activeId, "articles");
    assert.deepEqual(store.get().collections.items.map((item) => item.id), ["articles"]);
    assert.equal(store.get().session.draft, null);
    assert.deepEqual(store.get().list.records, []);
    assert.equal(store.get().list.selectedIds.size, 0);
    assert.equal(store.get().notice, null);
  }
});

test("a role change keeps an unrelated open article and its draft, while removing operational entries", async () => {
  const { actions, store, views } = activeWorkspace("articles");
  assert.equal(views.session(store.get()).isDirty, true);
  const previous = store.get().session;
  store.set(removeOperationalCollections);
  await actions.collections.refresh();
  assert.equal(store.get().session, previous);
  assert.equal(views.session(store.get()).isDirty, true);
  assert.equal(store.get().collections.activeId, "articles");
  assert.deepEqual(store.get().collections.items.map((item) => item.id), ["articles"]);
});

test("locking an open order removes its data without starting protected reads until restoration", async () => {
  const { actions, store } = activeWorkspace("orders");
  try {
    setEditorLocked(true);
    store.set(removeOperationalCollections);
    assert.equal(store.get().collections.activeId, "");
    assert.deepEqual(store.get().list.records, []);
    assert.equal(store.get().session.draft, null);
  } finally {
    setEditorLocked(false);
  }
  await actions.collections.refresh();
  assert.equal(store.get().collections.activeId, "articles");
});
