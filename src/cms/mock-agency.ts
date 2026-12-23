import type { AuthUser, Session } from "@three-acts/sdk/auth";
import { MOCK_FAIL_KEY, mockSetting, withMockFailures } from "./mock-faults";
import {
  acceptInvitation,
  agencySettingsView,
  assertInvitationUsable,
  applyCommand,
  canSignIn,
  changeMemberRole,
  checkLogo,
  conflict,
  createProject,
  createSite,
  createWorkspace,
  deleteWorkspace,
  directoryView,
  findPersonByEmail,
  findWorkspace,
  forbidden,
  invalid,
  notFound,
  invitationPreviewView,
  inviteMember,
  inviteTeammate,
  isAgencyAdmin,
  isAgencyError,
  markNotificationsRead,
  meView,
  membersView,
  notificationsView,
  readInvitation,
  removeMember,
  removeTeammate,
  renameProject,
  resendInvitation,
  revokeInvitation,
  setSiteFeatures,
  siteFeatureSettings,
  teamView,
  transferOwnership,
  updateSettings,
  updateTeammate,
  updateWorkspace,
  workspaceCapabilities,
  workspaceDetailView,
  type AgencyDocument,
  type Command,
  type Invitation,
  type InvitationSent
} from "@three-acts/authoring/agency";
import { ApiRequestError, LEGACY_SITE_FEATURES } from "@three-acts/sdk";
import { readFileAsDataUrl } from "../lib/read-file";
import { type AgencyClient } from "./agency-client";
import { mockSample } from "./mock-sample";
import { readSiteConfig, updateSiteConfig } from "./mock-site-config";
import {
  MOCK_OLDER_API_KEY, archiveSite, checkAccess, duplicateSite, featureUse, findSite, managedWorkspace, mockAvailableFeatures, mockSharedSites, requireUnused, restoreSite, retrySetup,
  setEditorAccess, updateSite, withAccess, withSites,
  type MockWorkspace as ManagedWorkspace
} from "./mock-sites";
import { createMockSiteContent } from "./mock-site-content";

/** Long enough to see loading states, short enough not to slow anyone down. */
const LATENCY_MS = 250;
const FAR_FUTURE = "2999-01-01T00:00:00.000Z";

const STORAGE_KEY = "three-acts:mock-agency";
/**
 * The mock behaves as if email is set up, so invitations "go out". Set this
 * key to `link` in session storage to see what happens without email: the
 * person gets a link to copy and send themselves.
 */
const DELIVERY_KEY = "three-acts:mock-delivery";

/**
 * The dashboard and the editor are separate page loads, so the mock keeps
 * its agency in this tab's session storage. A new tab starts from the
 * sample again.
 */
function storage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}

function loadStored(): AgencyDocument {
  try {
    const stored = JSON.parse(storage()?.getItem(STORAGE_KEY) ?? "null") as AgencyDocument | null;
    if (stored?.schema === 1 && Array.isArray(stored.people) && Array.isArray(stored.workspaces)) return stored;
  } catch {
    // Unreadable: start again from the sample.
  }
  return mockSample();
}

let doc: AgencyDocument = loadStored();

function commit(next: AgencyDocument): void {
  doc = next;
  try {
    storage()?.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: the change still lasts until the next reload.
  }
}

/** The sample agency as it stands in this tab, for the mock sign-in. */
export function mockAgencyDocument(): AgencyDocument {
  return doc;
}

/** Restores the sample agency (tests, or to start over). */
export function resetMockAgency(next: AgencyDocument = mockSample()): void {
  commit(next);
}

function toRequestError(error: unknown): unknown {
  if (!isAgencyError(error)) return error;
  return new ApiRequestError("api", error.code, error.message, error.status, error.field ? { field: error.field } : undefined);
}

export { MOCK_FAIL_KEY };

async function settle<T>(work: () => T, latency = LATENCY_MS): Promise<T> {
  if (latency) await new Promise((resolve) => setTimeout(resolve, latency));
  try {
    return work();
  } catch (error) {
    throw toRequestError(error);
  }
}

type MockWorkspace = AgencyDocument["workspaces"][number];

function detachSite(workspace: MockWorkspace, site: MockWorkspace["sites"][number]) {
  if (workspace.projects?.some(project => project.key === site.slug)) {
    throw conflict("address_taken", `Move ${site.name} to another project first. Its site key is already used by a project.`, "projectKey");
  }
  delete site.projectKey;
}

function randomId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

/** A mock session for a sample person. The mock auth client and invitation acceptance share it. */
export function mockSession(personId: string): Session {
  const person = doc.people.find(({ id }) => id === personId);
  if (!person) throw new ApiRequestError("api", "unauthorized", "Sign in again to continue.", 401);
  const user: AuthUser = { id: person.id, email: person.email, name: person.name, scope: "cms" };
  return { token: `mock-cms-session:${person.id}`, user, expiresAt: FAR_FUTURE };
}

/**
 * Signs in as a sample person by email, with any password. Mirrors the
 * agency sign-in: the person must exist and still have access somewhere.
 */
export function mockSignIn(email: string): Session {
  const person = findPersonByEmail(doc, email);
  if (!person || !canSignIn(doc, person.id)) {
    throw new ApiRequestError("api", "unauthorized", "No account for this email. Sign in as a sample person, like cameron@studio.example.", 401);
  }
  return mockSession(person.id);
}

function mockLink(invitation: Pick<Invitation, "id" | "nonce">): string {
  return `${window.location.origin}/invitations#${invitation.id}.${invitation.nonce}`;
}

function invitationFromToken(token: string): Invitation {
  const separator = token.lastIndexOf(".");
  const invitation = doc.invitations.find(({ id }) => id === token.slice(0, separator));
  if (!invitation || invitation.nonce !== token.slice(separator + 1)) {
    throw new ApiRequestError("api", "invitation_not_found", "This invitation was revoked, replaced by a newer email, or already used.", 404);
  }
  if (Date.parse(invitation.expiresAt) <= Date.now()) {
    throw new ApiRequestError("api", "invitation_expired", "This invitation has expired. Ask for a new one.", 410);
  }
  return invitation;
}

/**
 * The agency client for `VITE_CMS_BACKEND=mock`: runs the shared commands
 * against the sample agency in memory as the signed-in sample person.
 * Invitations are never emailed; every one returns a link to copy.
 */
export function createMockAgencyClient(currentPersonId: () => string | null): AgencyClient {
  const actor = () => {
    const id = currentPersonId();
    if (!id) throw new ApiRequestError("api", "unauthorized", "Sign in required.", 401);
    return id;
  };
  const commandContext = (actorId: string) => ({
    actorId,
    now: new Date().toISOString(),
    newId: randomId,
    newNonce: () => crypto.randomUUID().replaceAll("-", ""),
    allowLocalHttp: true
  });
  const run = <TInput, TResult>(command: Command<TInput, TResult>, input: TInput, actorId = actor()) => {
    const applied = applyCommand(doc, command, commandContext(actorId), input);
    commit(applied.doc);
    return applied.result;
  };
  const detail = (key: string) => withSites(doc, actor(), workspaceDetailView(doc, actor(), key));
  const members = (key: string) => withAccess(doc, actor(), membersView(doc, actor(), key, now()));
  /** Runs a site command and answers with the workspace, like the API. */
  const siteCommand = <TInput extends { key: string }>(command: Command<TInput, void>, input: TInput) => settle(() => {
    run(command, input);
    return detail(input.key);
  });
  // The pinned authoring package predates the move and delete-project commands.
  // Use the same permission check and atomic command transaction for both.
  const editProjects = (key: string, edit: (workspace: MockWorkspace) => void) => settle(() => {
    run((draft, context) => {
      const workspace = findWorkspace(draft, key);
      if (!workspace) throw notFound("This workspace no longer exists.");
      if (!workspaceCapabilities(draft, context.actorId, workspace).manageSites) throw forbidden();
      edit(workspace);
    }, {});
    return detail(key);
  });
  const sent = (invitation: Invitation): InvitationSent => storage()?.getItem(DELIVERY_KEY) === "link"
    ? { invitationId: invitation.id, delivery: "link", link: mockLink(invitation) }
    : { invitationId: invitation.id, delivery: "email" };
  const now = () => new Date().toISOString();

  return withMockFailures<AgencyClient>({
    me: () => settle(() => meView(doc, actor())),
    settings: () => settle(() => agencySettingsView(doc, actor())),
    updateSettings: (patch) => settle(() => {
      run(updateSettings, patch);
      return agencySettingsView(doc, actor());
    }),
    transferOwnership: (personId) => settle(() => {
      run(transferOwnership, { personId });
      return agencySettingsView(doc, actor());
    }),
    team: () => settle(() => teamView(doc, actor(), now())),
    inviteTeammate: (input) => settle(() => sent(run(inviteTeammate, input))),
    updateTeammate: (personId, patch) => settle(() => {
      run(updateTeammate, { personId, ...patch });
      return teamView(doc, actor(), now());
    }),
    removeTeammate: (personId) => settle(() => {
      run(removeTeammate, { personId });
      return teamView(doc, actor(), now());
    }),
    resendInvitation: (invitationId) => settle(() => sent(run(resendInvitation, { invitationId }))),
    invitationLink: (invitationId) => settle(() => mockLink(run(readInvitation, { invitationId }))),
    revokeInvitation: (invitationId) => settle(() => {
      run(revokeInvitation, { invitationId });
    }),
    workspaces: () => settle(() => directoryView(doc, actor()).map((view) => withSites(doc, actor(), view))),
    workspace: (key) => settle(() => detail(key)),
    createWorkspace: (input) => settle(() => {
      // Run first: `doc` is replaced by the write, so it must be read after it.
      const { key } = run(createWorkspace, input);
      return detail(key);
    }),
    updateWorkspace: (key, patch) => settle(() => {
      run(updateWorkspace, { key, ...patch });
      return detail(key);
    }),
    uploadWorkspaceLogo: async (key, file) => {
      const [bytes, dataUrl] = await Promise.all([file.arrayBuffer(), readFileAsDataUrl(file)]);
      return settle(() => {
        checkLogo(file.type, new Uint8Array(bytes));
        // The same permission check as saving settings.
        const { key: workspaceKey } = run(updateWorkspace, { key });
        // The mock has no file storage, so the picture stays inline in the session.
        const next = structuredClone(doc);
        const workspace = next.workspaces.find((candidate) => candidate.key === workspaceKey);
        if (workspace) workspace.logoUrl = dataUrl;
        commit(next);
        return detail(workspaceKey);
      });
    },
    deleteWorkspace: (key) => settle(() => {
      run(deleteWorkspace, { key });
    }),
    createProject: (key, input) => settle(() => {
      run(createProject, { key, ...input });
      return detail(key);
    }),
    renameProject: (key, projectKey, input) => settle(() => {
      run(renameProject, { key, projectKey, ...input });
      return detail(key);
    }),
    createSite: (key, input) => settle(() => {
      run(createSite, { key, ...input });
      return detail(key);
    }),
    deleteProject: (key, projectKey) => editProjects(key, workspace => {
      if (!workspace.projects?.some(project => project.key === projectKey)) throw notFound("This project no longer exists.");
      workspace.projects = workspace.projects.filter(project => project.key !== projectKey);
      for (const site of workspace.sites) {
        if (site.projectKey === projectKey) detachSite(workspace, site);
      }
    }),
    moveSite: (key, siteSlug, projectKey) => editProjects(key, workspace => {
      const site = workspace.sites.find(item => item.slug === siteSlug);
      if (!site) throw notFound("This site no longer exists.");
      if (projectKey === null) return detachSite(workspace, site);
      if (!workspace.projects?.some(project => project.key === projectKey)) throw invalid("projectKey", "Choose a project in this workspace.");
      site.projectKey = projectKey;
    }),
    updateSite: (key, siteSlug, patch) => siteCommand(updateSite, { key, siteSlug, ...patch }),
    duplicateSite: (key, siteSlug, { name, slug }) => siteCommand(duplicateSite, { key, siteSlug, name, slug }),
    archiveSite: (key, siteSlug) => siteCommand(archiveSite, { key, siteSlug }),
    restoreSite: (key, siteSlug) => siteCommand(restoreSite, { key, siteSlug }),
    retrySetup: (key, siteSlug) => siteCommand(retrySetup, { key, siteSlug }),
    availability: (key, slug) => settle(() => {
      const { sites, retiredSiteSlugs } = managedWorkspace(doc, actor(), key);
      const free = !sites.some((site) => site.slug === slug) && !retiredSiteSlugs.includes(slug);
      return {
        slug, org: "three-acts-sample", visibility: "private", available: free, ...(free ? {} : { alternative: `${slug}-2` }),
        checks: { source: free, github: true, vercel: true, domain: true }
      };
    }),
    siteConfig: (key, siteSlug) => settle(() => run(readSiteConfig, { key, siteSlug })),
    updateSiteConfig: (key, siteSlug, patch) => settle(() => run(updateSiteConfig, { key, siteSlug, patch })),
    sharedSite: () => settle(mockSharedSites),
    siteFeatures: (key, siteSlug, signal) => settle(() => {
      if (signal?.aborted) throw new ApiRequestError("aborted", "aborted", "The API request was cancelled.");
      const settings = { ...siteFeatureSettings(doc, commandContext(actor()), { key, siteSlug }), available: mockAvailableFeatures() };
      if (mockSetting(MOCK_OLDER_API_KEY) === "on") return settings;
      const workspace = findWorkspace(doc, key)!;
      // Only the people who can switch a capability off are told what it holds.
      const inUse = workspaceCapabilities(doc, actor(), workspace).manageSites ? featureUse(findSite(workspace, siteSlug), settings.features) : {};
      return { ...settings, defaults: [...LEGACY_SITE_FEATURES], inUse };
    }),
    updateSiteFeatures: (key, siteSlug, features) => settle(() => run((draft, context, next: typeof features) => {
      const before = siteFeatureSettings(draft, context, { key, siteSlug }).features;
      return setSiteFeatures(draft, context, {
        key, siteSlug, features: next,
        validate: (_workspace, site, enabled) => {
          const available = mockAvailableFeatures();
          if (enabled.some((feature) => !available.includes(feature))) {
            throw invalid("features", "Shared sites currently support editorial content, forms and analytics only.");
          }
          requireUnused(site, before.filter((feature) => !enabled.includes(feature)));
        }
      });
    }, features)),
    members: (key) => settle(() => members(key)),
    inviteMember: (key, { access, ...input }) => settle(() => sent(run((draft, context, invite: typeof input) => {
      const allowed = access && checkAccess(managedWorkspace(draft, context.actorId, key), access);
      const invitation = inviteMember(draft, context, { key, ...invite });
      if (allowed) Object.assign(invitation.target, { access: allowed });
      return invitation;
    }, input))),
    setEditorAccess: (key, personId, access) => settle(() => ({ access: run(setEditorAccess, { key, personId, access }) })),
    changeMemberRole: (key, personId, role) => settle(() => {
      run(changeMemberRole, { key, personId, role });
      return visibleMembers(key);
    }),
    removeMember: (key, personId) => settle(() => {
      run(removeMember, { key, personId });
      return visibleMembers(key);
    }),
    notifications: () => settle(() => notificationsView(doc, actor())),
    markNotificationsRead: () => settle(() => {
      run(markNotificationsRead, undefined);
    }),
    previewInvitation: (token) => settle(() => {
      const invitation = invitationFromToken(token);
      assertInvitationUsable(doc, invitation, now());
      return invitationPreviewView(doc, invitation);
    }),
    acceptInvitation: (token, input) => settle(() => {
      const invitation = invitationFromToken(token);
      if (input.password.length < 8) {
        throw new ApiRequestError("api", "invalid", "Use at least 8 characters.", 422, { field: "password" });
      }
      // The mock keeps no real passwords: an existing sample person's password is whatever they type.
      const existing = findPersonByEmail(doc, invitation.email);
      const person = run(acceptInvitation, existing?.passwordHash
        ? { invitationId: invitation.id, passwordVerified: true }
        : { invitationId: invitation.id, name: input.name, passwordHash: "mock-password" }, "invitation");
      const { target } = invitation;
      if (target.kind === "workspace" && "access" in target) {
        const next = structuredClone(doc);
        const workspace: ManagedWorkspace | undefined = findWorkspace(next, target.workspaceKey);
        const member = workspace?.members.find(({ personId, role }) => personId === person.id && role === "editor");
        if (member) member.access = target.access as ManagedWorkspace["members"][number]["access"];
        commit(next);
      }
      return mockSession(person.id);
    }),

    siteContent: withMockFailures(createMockSiteContent({
      settle,
      authorize(key, siteSlug, right) {
        const id = actor();
        const workspace = findWorkspace(doc, key);
        // The pinned package predates `manageCollections`. It means the same people: agency owners and admins.
        if (!workspace || !(right === "manageSites" ? workspaceCapabilities(doc, id, workspace).manageSites : isAgencyAdmin(doc, id))) throw forbidden();
        if (!workspace.sites.some(({ slug }) => slug === siteSlug)) throw notFound("Site not found.");
      }
    }), "siteContent.")
  });

  /** After leaving a workspace yourself there's nothing left to show. */
  function visibleMembers(key: string) {
    try {
      return members(key);
    } catch (error) {
      if (isAgencyError(error) && error.status === 404) return null;
      throw error;
    }
  }
}
