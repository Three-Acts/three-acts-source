import {
  conflict,
  createSite,
  findWorkspace,
  forbidden,
  invalid,
  isAgencyAdmin,
  notFound,
  requireName,
  requireWebsiteOrigin,
  workspaceCapabilities,
  workspaceRole,
  type AgencyDocument,
  type Command,
  type MembersView,
  type WorkspaceView
} from "@three-acts/authoring/agency";
import { SITE_FEATURES, type SiteFeature } from "@three-acts/sdk";
import { SHARED_SITE_FEATURES, type EditorAccess } from "./agency-client";
import type { SavedConfig } from "./mock-site-config";
import { mockSetting } from "./mock-faults";
import type { ClientSite, ClientWorkspace } from "./resolve-backend";
import { EMAIL_KEY, PAUSE_SETTLES_MS, type AffectedPayments, type SitePayments } from "./site-config";

/**
 * Site management for the mock agency. The pinned authoring package predates
 * these commands, so they mirror the API's rules here.
 *
 * Switches (sessionStorage), to see hosting and shared-site states:
 * - `three-acts:mock-hosting`: turns on managed hosting. Lists sites as
 *   `workspace/site=reconcile`, separated by commas; or just `on`.
 * - `three-acts:mock-shared`: `on` puts every site on the shared CMS, `shop` on one where shops and accounts work too.
 * - `three-acts:mock-open-payments`: how many payments are still open.
 * - `three-acts:mock-older-api`: `on` leaves out the archived sites, like an API from before sites could be archived.
 */
export const MOCK_HOSTING_KEY = "three-acts:mock-hosting";
export const MOCK_SHARED_KEY = "three-acts:mock-shared";
export const MOCK_OPEN_PAYMENTS_KEY = "three-acts:mock-open-payments";
export const MOCK_OLDER_API_KEY = "three-acts:mock-older-api";

type DocWorkspace = AgencyDocument["workspaces"][number];
export type MockSite = DocWorkspace["sites"][number] & { config?: SavedConfig; hosting?: ClientSite["hosting"] };
export type MockWorkspace = Omit<DocWorkspace, "sites" | "members"> & {
  sites: MockSite[];
  members: (DocWorkspace["members"][number] & { access?: EditorAccess })[];
  archivedSites?: { site: MockSite; archivedAt: string; archivedBy: string }[];
};
type Target = { key: string; siteSlug: string };

export const mockSharedSites = () => ["on", "shop"].includes(mockSetting(MOCK_SHARED_KEY) ?? "");
export const mockAvailableFeatures = (): SiteFeature[] =>
  SITE_FEATURES.filter((feature) => mockSetting(MOCK_SHARED_KEY) !== "on" || SHARED_SITE_FEATURES.includes(feature));

function hostingStates(): Map<string, string> | undefined {
  const setting = mockSetting(MOCK_HOSTING_KEY);
  if (!setting) return undefined;
  return new Map(setting.split(",").map((entry) => entry.trim().split("=") as [string, string]));
}

/** The workspace, for someone who can manage its sites. */
export function managedWorkspace(doc: AgencyDocument, actorId: string, key: string): MockWorkspace {
  const workspace = findWorkspace(doc, key);
  if (!workspace || !workspaceRole(doc, actorId, workspace)) throw notFound("This workspace no longer exists.");
  if (!workspaceCapabilities(doc, actorId, workspace).manageSites) throw forbidden();
  return workspace;
}

export function findSite(workspace: MockWorkspace, slug: string): MockSite {
  const site = workspace.sites.find((candidate) => candidate.slug === slug);
  if (!site) throw notFound("This site no longer exists.");
  return site;
}

function hostingFor(workspace: MockWorkspace, site: MockSite): ClientSite["hosting"] {
  if (site.hosting) return site.hosting;
  const state = hostingStates()?.get(`${workspace.key}/${site.slug}`);
  if (state !== "failed" && state !== "reconcile" && state !== "working") return undefined;
  return {
    state, step: "production", visibility: "private",
    ...(state === "working" ? {} : { problem: state === "failed"
      ? { provider: "github", message: "GitHub refused the request. Check that SOURCE_GITHUB_TOKEN can create repositories, then retry." }
      : { provider: "vercel", message: "Vercel didn’t confirm the last request. Check the project in Vercel, then retry." } })
  };
}

export function openPayments(): AffectedPayments {
  const total = Number(mockSetting(MOCK_OPEN_PAYMENTS_KEY)) || 0;
  return {
    total,
    attempts: Array.from({ length: Math.min(total, 1000) }, (_, index) => ({
      attemptId: `sample-attempt-${index + 1}`, provider: "stripe", reference: index ? `cs_test_sample_${index + 1}` : null,
      status: index ? "pending" : "reserved", createdAt: new Date(Date.now() - (index + 1) * 90_000).toISOString()
    }))
  };
}

/** What the API needs before it changes where money goes, or archives a site that takes it. */
export function requireSettledPayments({ paused, pausedAt }: SitePayments, now: string): void {
  if (!paused || !pausedAt) throw conflict("payments_active", "Pause payments for this site first, then try again once open payments have settled.");
  if (Date.parse(now) - Date.parse(pausedAt) < PAUSE_SETTLES_MS) {
    throw conflict("payments_pausing", "Payments were paused less than a minute ago. Wait a minute so checkouts already in progress can finish.");
  }
  const { total } = openPayments();
  if (!total) return;
  const [are, them] = total === 1 ? ["payment is", "it"] : ["payments are", "them"];
  throw conflict("payments_unsettled", `${total} ${are} still open. Wait for ${them} to settle or reconcile ${them} first.`);
}

export const updateSite: Command<Target & { name?: string; siteUrl?: string | null }, void> = (doc, context, { key, siteSlug, name, siteUrl }) => {
  const workspace = managedWorkspace(doc, context.actorId, key);
  const site = findSite(workspace, siteSlug);
  if (name !== undefined) site.name = requireName("name", name, "name for the site");
  if (siteUrl === undefined) return;
  if (hostingFor(workspace, site)) throw invalid("siteUrl", "Source manages this address. Connect a domain in the site’s publishing settings instead.", "address_managed");
  const origin = requireWebsiteOrigin("siteUrl", siteUrl, Boolean(context.allowLocalHttp));
  if (origin) site.siteUrl = origin;
  else delete site.siteUrl;
};

export const duplicateSite: Command<Target & { name: string; slug: string }, void> = (doc, context, { key, siteSlug, name, slug }) => {
  const workspace = managedWorkspace(doc, context.actorId, key);
  if (!isAgencyAdmin(doc, context.actorId)) throw forbidden("An agency administrator must duplicate a site.");
  const source = findSite(workspace, siteSlug);
  const copy: MockSite = createSite(doc, context, { key: workspace.key, name, slug, projectKey: source.projectKey });
  if (source.features) copy.features = [...source.features];
  else delete copy.features;
  if (source.config) {
    copy.config = { ...structuredClone(source.config), version: 1, secrets: {} };
    // A sender that used the site's own email account would move to the agency's.
    if (source.config.secrets[EMAIL_KEY]) delete copy.config.email;
  }
};

export const archiveSite: Command<Target, void> = (doc, context, { key, siteSlug }) => {
  const workspace = managedWorkspace(doc, context.actorId, key);
  const site = findSite(workspace, siteSlug);
  if (site.config?.payments) requireSettledPayments(site.config.payments, context.now);
  workspace.sites = workspace.sites.filter((candidate) => candidate !== site);
  workspace.retiredSiteSlugs.push(site.slug);
  (workspace.archivedSites ??= []).push({ site, archivedAt: context.now, archivedBy: context.actorId });
};

export const restoreSite: Command<Target, void> = (doc, context, { key, siteSlug }) => {
  const workspace = managedWorkspace(doc, context.actorId, key);
  const site = workspace.archivedSites?.find((entry) => entry.site.slug === siteSlug)?.site;
  if (!site) throw notFound("This site isn’t archived in this workspace.");
  if (!workspace.projects?.some((project) => project.key === site.projectKey)) delete site.projectKey;
  if (site.projectKey === undefined && workspace.projects?.some((project) => project.key === site.slug)) {
    throw conflict("address_taken", `A project already uses ${site.slug}, so ${site.name} can’t be restored outside a project. Delete that project first.`, "projectKey");
  }
  workspace.archivedSites = workspace.archivedSites?.filter((entry) => entry.site !== site);
  workspace.retiredSiteSlugs = workspace.retiredSiteSlugs.filter((slug) => slug !== site.slug);
  workspace.sites.push(site);
};

export const retrySetup: Command<Target, void> = (doc, context, { key, siteSlug }) => {
  const workspace = managedWorkspace(doc, context.actorId, key);
  if (!isAgencyAdmin(doc, context.actorId)) throw forbidden("An agency administrator must set up hosting.");
  findSite(workspace, siteSlug).hosting = { state: "ready", step: "complete", visibility: "private" };
};

/** The selection replaces the previous one. Archived sites can be kept, never newly granted. */
export function checkAccess(workspace: MockWorkspace, access: EditorAccess, held?: EditorAccess): EditorAccess {
  const known = access.sites.every((slug) => workspace.sites.some((site) => site.slug === slug) ||
    (held?.sites.includes(slug) && workspace.archivedSites?.some(({ site }) => site.slug === slug)));
  if (!known || !access.projects.every((key) => workspace.projects?.some((project) => project.key === key))) {
    throw invalid("access", "Choose projects and sites within this workspace.");
  }
  return { sites: [...new Set(access.sites)], projects: [...new Set(access.projects)] };
}

export const setEditorAccess: Command<{ key: string; personId: string; access: EditorAccess | null }, EditorAccess | null> = (doc, context, { key, personId, access }) => {
  const workspace = managedWorkspace(doc, context.actorId, key);
  const member = workspace.members.find((candidate) => candidate.personId === personId);
  if (!member) throw notFound("This person is no longer a member.");
  if (member.role !== "editor" || isAgencyAdmin(doc, personId)) throw invalid("access", "Choose an editor and supply a scope or explicitly grant the whole workspace.");
  if (access) member.access = checkAccess(workspace, access, member.access);
  else delete member.access;
  return access;
};

/** Adds what the API's workspace view has and the pinned package's doesn't. */
export function withSites(doc: AgencyDocument, personId: string, view: WorkspaceView): WorkspaceView & ClientWorkspace {
  const workspace: MockWorkspace | undefined = findWorkspace(doc, view.key);
  if (!workspace) return view;
  const agencyAdmin = isAgencyAdmin(doc, personId);
  const access = agencyAdmin ? undefined : workspace.members.find((member) => member.personId === personId)?.access;
  const manage = view.capabilities.manageSites;
  const sites = workspace.sites.filter((site) => !access || access.sites.includes(site.slug) || access.projects.includes(site.projectKey ?? site.slug));
  return {
    ...view,
    ...(hostingStates() ? { setup: { allowed: agencyAdmin, org: "three-acts-sample", visibility: "private" as const } } : {}),
    sites: sites.map((site) => {
      const hosting = hostingFor(workspace, site);
      const shown = view.sites.find(({ slug }) => slug === site.slug)!;
      return hosting ? { ...shown, hosting: { ...hosting, problem: agencyAdmin ? hosting.problem : undefined } } : shown;
    }),
    capabilities: { ...view.capabilities, ...(manage && { editorAccess: true as const }) },
    ...(manage && mockSetting(MOCK_OLDER_API_KEY) !== "on" ? {
      archivedSites: (workspace.archivedSites ?? [])
        .map(({ site, archivedAt }) => ({ slug: site.slug, name: site.name, archivedAt }))
        .sort((left, right) => right.archivedAt.localeCompare(left.archivedAt))
    } : {})
  };
}

/** Members' site access, for people who can change it. */
export function withAccess(doc: AgencyDocument, personId: string, view: MembersView): MembersView {
  const workspace: MockWorkspace | undefined = findWorkspace(doc, view.workspace.key);
  if (!workspace || !workspaceCapabilities(doc, personId, workspace as DocWorkspace).manageMembers) return view;
  return {
    ...view,
    members: view.members.map((member) => {
      const access = workspace.members.find((candidate) => candidate.personId === member.id)?.access;
      return access ? { ...member, access } : member;
    })
  };
}
