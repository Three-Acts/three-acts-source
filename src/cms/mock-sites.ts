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
import { SHARED_SITE_FEATURES, type EditorAccess, type SiteFeatureUse } from "./agency-client";
import type { SavedConfig } from "./mock-site-config";
import { mockSetting } from "./mock-faults";
import type { ClientSite, ClientWorkspace } from "./resolve-backend";

/**
 * Site management for the mock agency. The pinned authoring package predates
 * these commands, so they mirror the API's rules here.
 *
 * Switches (sessionStorage), to see hosting and shared-site states:
 * - `three-acts:mock-hosting`: turns on managed hosting. Lists sites as
 *   `workspace/site=reconcile`, separated by commas; or just `on`.
 * - `three-acts:mock-shared`: `on` puts every site on the shared CMS, `shop` on one where shops and accounts work too.
 * - `three-acts:mock-late-payments`: how many payments arrived after their checkout ended.
 * - `three-acts:mock-older-api`: `on` leaves out the archived sites and what capabilities hold, like an API from before either.
 */
export const MOCK_HOSTING_KEY = "three-acts:mock-hosting";
export const MOCK_SHARED_KEY = "three-acts:mock-shared";
export const MOCK_LATE_PAYMENTS_KEY = "three-acts:mock-late-payments";
export const MOCK_OLDER_API_KEY = "three-acts:mock-older-api";

type DocWorkspace = AgencyDocument["workspaces"][number];
export type MockSite = DocWorkspace["sites"][number] & { config?: SavedConfig; hosting?: ClientSite["hosting"]; inUse?: SiteFeatureUse };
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
      ? { provider: "github", message: "GitHub refused the connection." }
      : { provider: "vercel", message: "Vercel didn’t confirm the last request. Check the project in Vercel, then retry." } })
  };
}

/** What the switched-on capabilities hold. */
export function featureUse({ inUse }: MockSite, features: readonly SiteFeature[]): SiteFeatureUse {
  return Object.fromEntries(Object.entries(inUse ?? {}).filter(([feature]) => features.includes(feature as SiteFeature)));
}

/** Like the API, a capability can’t be switched off while something uses it. */
export function requireUnused(site: MockSite, features: readonly SiteFeature[]): void {
  const { analytics, auth, commerce, forms } = featureUse(site, features);
  const counted = (count: number | undefined, noun: string) => count ? [`${count} ${noun}${count === 1 ? "" : "s"}`] : [];
  const held = [...counted(auth, "customer"), ...counted(commerce, "product"), ...counted(forms, "form"), ...(analytics ? ["an analytics provider"] : [])];
  if (held.length) throw conflict("capability_in_use", `This site still has ${new Intl.ListFormat("en-GB").format(held)}. Remove what uses it before you switch this off.`);
}

/** Like the API, payments under way don’t hold up archiving. Money that needs a person does. */
function requireHandledPayments({ name }: MockSite): void {
  const count = Number(mockSetting(MOCK_LATE_PAYMENTS_KEY)) || 0;
  if (!count) return;
  throw conflict("payments_unsettled", count === 1
    ? `Money arrived for 1 checkout on ${name} after it ended. Check it at the top of Orders, then mark it as handled.`
    : `Money arrived for ${count} checkouts on ${name} after they ended. Check them at the top of Orders, then mark them as handled.`);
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
  if (source.config) copy.config = { ...structuredClone(source.config), version: 1 };
};

export const archiveSite: Command<Target, void> = (doc, context, { key, siteSlug }) => {
  const workspace = managedWorkspace(doc, context.actorId, key);
  const site = findSite(workspace, siteSlug);
  requireHandledPayments(site);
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
      return hosting && agencyAdmin ? { ...shown, hosting } : shown;
    }),
    capabilities: { ...view.capabilities, ...(manage && { editorAccess: true as const }) },
    ...(manage && mockSetting(MOCK_OLDER_API_KEY) !== "on" ? {
      archivedSites: (workspace.archivedSites ?? [])
        .map(({ site, archivedAt, archivedBy }) => ({
          slug: site.slug, name: site.name, siteUrl: site.siteUrl, archivedAt, archivedBy: doc.people.find(({ id }) => id === archivedBy)?.name
        }))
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
