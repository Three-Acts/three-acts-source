import { ApiRequestError, parseSiteFeatures, SITE_FEATURES, siteApiPaths, type SiteFeature, type SiteFeatureSettings as SavedFeatureSettings } from "@three-acts/sdk";
import type { ApiFetch, Session } from "@three-acts/sdk/auth";
import type {
  AgencySettingsView,
  InvitationPreview,
  InvitationSent,
  MeView,
  MembersView,
  NotificationView,
  ProjectSharingView,
  TeamRole,
  TeamView,
  WorkspaceRole,
  WorkspaceView
} from "@three-acts/authoring/agency";
import type { SiteConfig, SiteConfigPatch } from "./site-config";
import { readFileAsBase64 } from "../lib/read-file";
import { createSiteContentClient, type SiteContentClient } from "./site-content-client";

export type SiteAvailability = {
  slug: string; org: string; visibility: "public" | "private"; available: boolean; alternative?: string;
  bucket?: string;
  checks: { source: boolean; github: boolean; vercel: boolean; domain: boolean; storage?: boolean };
};
export type SiteInput = {
  name: string; slug: string; siteUrl?: string; projectKey?: string;
  confirm?: boolean; visibility?: SiteAvailability["visibility"];
};
export type DuplicateSiteInput = Pick<SiteInput, "name" | "slug" | "confirm" | "visibility">;
/** What a site on the shared CMS supports when an older API doesn't say what's available. */
export const SHARED_SITE_FEATURES: readonly SiteFeature[] = ["forms", "analytics"];
export type EditorAccess = { projects: string[]; sites: string[] };
export type WorkspaceInvitation = { email: string; role: WorkspaceRole; access?: EditorAccess };
export type SettingsPatch = Partial<{ name: string; replyTo: string; teamDomains: string[]; clientsCanInvite: boolean }>;
export type TeammatePatch = { role?: TeamRole; workspaceKeys?: string[] };
export type WorkspacePatch = Partial<{ name: string; slug: string; logoUrl: string | null }>;
export type AcceptInvitationInput = { name?: string; password: string };
/** How many forms, products or customers use a capability, so it can't be switched off. For analytics, 1 when a provider is set. */
export type SiteFeatureUse = Partial<Record<"forms" | "commerce" | "auth" | "analytics", number>>;
/**
 * `available` is what the site can turn on and `defaults` what the platform
 * would. Older APIs leave these and `inUse` out, and so does the answer to a save.
 */
export type SiteFeatureSettings = SavedFeatureSettings & { available?: SiteFeature[]; defaults?: SiteFeature[]; inUse?: SiteFeatureUse };

/**
 * People, roles, workspaces, projects and settings. The REST client calls
 * `/api/cms/agency/*`; the mock runs the same commands in memory. The server
 * checks every permission again, so a view's capabilities only decide what
 * the CMS offers, never what it's allowed to do.
 */
export interface AgencyClient {
  me(): Promise<MeView>;

  settings(): Promise<AgencySettingsView>;
  updateSettings(patch: SettingsPatch): Promise<AgencySettingsView>;
  transferOwnership(personId: string): Promise<AgencySettingsView>;

  team(): Promise<TeamView>;
  inviteTeammate(input: { email: string; role: TeamRole; workspaceKeys: string[] }): Promise<InvitationSent>;
  updateTeammate(personId: string, patch: TeammatePatch): Promise<TeamView>;
  removeTeammate(personId: string): Promise<TeamView>;

  resendInvitation(invitationId: string): Promise<InvitationSent>;
  invitationLink(invitationId: string): Promise<string>;
  revokeInvitation(invitationId: string): Promise<void>;

  workspaces(): Promise<WorkspaceView[]>;
  workspace(key: string): Promise<WorkspaceView>;
  createWorkspace(input: { name: string; slug: string }): Promise<WorkspaceView>;
  updateWorkspace(key: string, patch: WorkspacePatch): Promise<WorkspaceView>;
  /** Checks and stores a new logo (square PNG or SVG), then points the workspace at it. */
  uploadWorkspaceLogo(key: string, file: File): Promise<WorkspaceView>;
  deleteWorkspace(key: string): Promise<void>;
  createProject(key: string, input: { name: string; slug: string }): Promise<WorkspaceView>;
  renameProject(key: string, projectKey: string, input: { name: string }): Promise<WorkspaceView>;
  deleteProject(key: string, projectKey: string): Promise<WorkspaceView>;
  projectSharing?(key: string, projectKey: string, signal?: AbortSignal): Promise<ProjectSharingView>;
  availability?(key: string, slug: string, projectKey?: string): Promise<SiteAvailability>;
  retrySetup?(key: string, slug: string): Promise<WorkspaceView>;
  createSite(key: string, input: SiteInput): Promise<WorkspaceView>;
  moveSite(key: string, siteSlug: string, projectKey: string | null): Promise<WorkspaceView>;
  updateSite(key: string, siteSlug: string, patch: { name?: string; siteUrl?: string | null }): Promise<WorkspaceView>;
  /** Copies the setup, never content, media, addresses or keys. */
  duplicateSite(key: string, siteSlug: string, input: DuplicateSiteInput): Promise<WorkspaceView>;
  /** Takes the site out of Source and keeps everything for `restoreSite`. The public website stays online. */
  archiveSite(key: string, siteSlug: string): Promise<WorkspaceView>;
  restoreSite(key: string, siteSlug: string): Promise<WorkspaceView>;
  siteConfig(key: string, siteSlug: string, signal?: AbortSignal): Promise<SiteConfig>;
  updateSiteConfig(key: string, siteSlug: string, patch: SiteConfigPatch): Promise<SiteConfig>;
  /** Whether the site is on the shared CMS, which supports fewer features. */
  sharedSite(key: string, siteSlug: string, signal?: AbortSignal): Promise<boolean>;
  siteFeatures(key: string, siteSlug: string, signal?: AbortSignal): Promise<SiteFeatureSettings>;
  updateSiteFeatures(key: string, siteSlug: string, features: readonly SiteFeature[] | null): Promise<SiteFeatureSettings>;

  members(key: string): Promise<MembersView>;
  inviteMember(key: string, input: WorkspaceInvitation): Promise<InvitationSent>;
  setEditorAccess?(key: string, personId: string, access: EditorAccess | null): Promise<{ access: EditorAccess | null }>;
  changeMemberRole(key: string, personId: string, role: WorkspaceRole): Promise<MembersView | null>;
  removeMember(key: string, personId: string): Promise<MembersView | null>;

  notifications(): Promise<NotificationView[]>;
  markNotificationsRead(): Promise<void>;

  /** Signed out: what the invitation link opens. */
  previewInvitation(token: string): Promise<InvitationPreview>;
  /** Signed out: accepts and returns the new session. */
  acceptInvitation(token: string, input: AcceptInvitationInput): Promise<Session>;

  /** A site's collections, forms and usage. */
  siteContent: SiteContentClient;
}

const segment = encodeURIComponent;

/**
 * Newer APIs send this list to everyone who can manage sites. The same request
 * that archives a site there deletes it for good on an older API, which never
 * sends the list.
 */
export function canArchiveSites(workspace: object): boolean {
  return "archivedSites" in workspace && Array.isArray(workspace.archivedSites);
}

/** A capability this version doesn't know yet can't be offered. */
function knownFeatures(list: unknown): SiteFeature[] {
  if (!Array.isArray(list)) throw new Error("Invalid capabilities.");
  return SITE_FEATURES.filter((feature) => list.includes(feature));
}

function readSiteFeatureSettings(data: unknown): SiteFeatureSettings {
  try {
    if (!data || typeof data !== "object" || !("features" in data) || !("override" in data)) {
      throw new Error("Missing capability settings.");
    }
    const { available, defaults, inUse } = data as { available?: unknown; defaults?: unknown; inUse?: SiteFeatureUse };
    return {
      features: parseSiteFeatures(data.features),
      override: data.override === null ? null : parseSiteFeatures(data.override),
      ...(available === undefined ? {} : { available: knownFeatures(available) }),
      ...(defaults === undefined ? {} : { defaults: knownFeatures(defaults) }),
      ...(inUse === undefined ? {} : { inUse })
    };
  } catch {
    throw new ApiRequestError("unreadable", "invalid_response", "The API returned invalid website capability settings.");
  }
}

/** A site's capabilities with what it can turn on, worked out from its hosting when an older API doesn't say. */
export async function loadSiteCapabilities(
  agency: Pick<AgencyClient, "siteFeatures" | "sharedSite">, key: string, siteSlug: string, signal?: AbortSignal
): Promise<SiteFeatureSettings & { available: SiteFeature[] }> {
  const settings = await agency.siteFeatures(key, siteSlug, signal);
  const available = settings.available ?? [...await agency.sharedSite(key, siteSlug, signal) ? SHARED_SITE_FEATURES : SITE_FEATURES];
  return { ...settings, available };
}

export function createRestAgencyClient(apiFetch: ApiFetch): AgencyClient {
  const call = <T>(method: string, path: string, body?: unknown) =>
    apiFetch<T>(`/cms/agency/${path}`, body === undefined ? { method } : { method, body: JSON.stringify(body) });
  const invitation = <T>(body: Record<string, unknown>) => apiFetch<T>("/auth/invitation", { method: "POST", body: JSON.stringify(body) });

  const site = (key: string, slug: string) => `workspaces/${segment(key)}/sites/${segment(slug)}`;

  return {
    me: () => call("GET", "me"),
    settings: () => call("GET", "settings"),
    updateSettings: (patch) => call("PATCH", "settings", patch),
    transferOwnership: (personId) => call("POST", "settings/transfer", { personId }),
    team: () => call("GET", "team"),
    inviteTeammate: (input) => call("POST", "team/invitations", input),
    updateTeammate: (personId, patch) => call("PATCH", `team/people/${segment(personId)}`, patch),
    removeTeammate: (personId) => call("DELETE", `team/people/${segment(personId)}`),
    resendInvitation: (id) => call("POST", `invitations/${segment(id)}/resend`),
    invitationLink: async (id) => (await call<{ link: string }>("GET", `invitations/${segment(id)}/link`)).link,
    revokeInvitation: async (id) => {
      await call("DELETE", `invitations/${segment(id)}`);
    },
    workspaces: () => call("GET", "workspaces"),
    workspace: (key) => call("GET", `workspaces/${segment(key)}`),
    createWorkspace: (input) => call("POST", "workspaces", input),
    updateWorkspace: (key, patch) => call("PATCH", `workspaces/${segment(key)}`, patch),
    uploadWorkspaceLogo: async (key, file) => call("POST", `workspaces/${segment(key)}/logo`, { contentType: file.type, data: await readFileAsBase64(file) }),
    deleteWorkspace: async (key) => {
      await call("DELETE", `workspaces/${segment(key)}`);
    },
    createProject: (key, input) => call("POST", `workspaces/${segment(key)}/projects`, input),
    renameProject: (key, projectKey, input) => call("PATCH", `workspaces/${segment(key)}/projects/${segment(projectKey)}`, input),
    deleteProject: (key, projectKey) => call("DELETE", `workspaces/${segment(key)}/projects/${segment(projectKey)}`),
    projectSharing: (key, projectKey, signal) =>
      apiFetch<ProjectSharingView>(`/cms/agency/workspaces/${segment(key)}/projects/${segment(projectKey)}/sharing`, { signal }),
    availability: (key, slug, projectKey) => call("POST", `workspaces/${segment(key)}/sites/availability`, { slug, projectKey }),
    retrySetup: (key, slug) => call("POST", `workspaces/${segment(key)}/sites/${segment(slug)}/provision`, { confirm: true }),
    createSite: (key, input) => call("POST", `workspaces/${segment(key)}/sites`, input),
    moveSite: (key, siteSlug, projectKey) => call("PATCH", `workspaces/${segment(key)}/sites/${segment(siteSlug)}/project`, { projectKey }),
    updateSite: (key, siteSlug, patch) => call("PATCH", site(key, siteSlug), patch),
    duplicateSite: (key, siteSlug, input) => call("POST", `${site(key, siteSlug)}/duplicate`, input),
    archiveSite: async (key, siteSlug) => {
      // Asked every time, because the API may have been rolled back since the dashboard loaded.
      if (!canArchiveSites(await call<WorkspaceView>("GET", `workspaces/${segment(key)}`))) {
        throw new ApiRequestError("api", "archive_unavailable", "Sites can’t be archived until Source is updated. Nothing was changed. Ask your developer to update it.", 404);
      }
      return call("DELETE", site(key, siteSlug));
    },
    restoreSite: (key, siteSlug) => call("POST", `${site(key, siteSlug)}/restore`),
    siteConfig: (key, siteSlug, signal) => apiFetch<SiteConfig>(`/cms/agency/${site(key, siteSlug)}/config`, { method: "GET", signal }),
    updateSiteConfig: (key, siteSlug, patch) => call("PATCH", `${site(key, siteSlug)}/config`, patch),
    // Asked only of an API older than `available`, which measures shared sites alone.
    sharedSite: (key, siteSlug, signal) => apiFetch<unknown>(`/cms/agency/${site(key, siteSlug)}/usage`, { method: "GET", signal }).then(
      () => true,
      (error: unknown) => {
        if (error instanceof ApiRequestError && error.status === 404) return false;
        throw error;
      }
    ),
    siteFeatures: (key, siteSlug, signal) => apiFetch<unknown>(siteApiPaths.agencyFeatures(key, siteSlug), { method: "GET", signal })
      .then(readSiteFeatureSettings),
    updateSiteFeatures: (key, siteSlug, features) => apiFetch<unknown>(siteApiPaths.agencyFeatures(key, siteSlug), {
      method: "PATCH", body: JSON.stringify({ features })
    }).then(readSiteFeatureSettings),
    members: (key) => call("GET", `workspaces/${segment(key)}/members`),
    // Never fall back to the older route if a scoped invitation is rejected.
    inviteMember: (key, input) => call("POST", `workspaces/${segment(key)}/invitations${input.access ? "/scoped" : ""}`, input),
    setEditorAccess: (key, personId, access) => call("PATCH", `workspaces/${segment(key)}/members/${segment(personId)}/access`, { access }),
    changeMemberRole: (key, personId, role) => call("PATCH", `workspaces/${segment(key)}/members/${segment(personId)}`, { role }),
    removeMember: (key, personId) => call("DELETE", `workspaces/${segment(key)}/members/${segment(personId)}`),
    notifications: () => call("GET", "notifications"),
    markNotificationsRead: async () => {
      await call("POST", "notifications/read");
    },
    previewInvitation: (token) => invitation({ token, action: "preview" }),
    acceptInvitation: (token, input) => invitation({ token, action: "accept", ...input }),

    siteContent: createSiteContentClient(call)
  };
}
