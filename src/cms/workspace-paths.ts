export const WORKSPACES_PATH = "/workspaces";
/** The agency's tabs sit at the root, so no workspace slug can ever shadow them. */
export const TEAM_PATH = "/team";
export const SETTINGS_PATH = "/settings";
/** Where an invitation link lands: `/invitations#<token>`. The token stays in the fragment, out of server logs. */
export const INVITATIONS_PATH = "/invitations";

/**
 * The token of an invitation link (`/invitations#<token>`), or `undefined`
 * anywhere else. An invitation link that lost its fragment gives `""`, so the
 * screen can say the link is incomplete instead of opening sign-in.
 */
export function invitationToken({ hash, pathname }: { hash: string; pathname: string }): string | undefined {
  if (pathname.replace(/\/+$/, "") !== INVITATIONS_PATH) return undefined;
  try {
    return decodeURIComponent(hash.replace(/^#/, "")).trim();
  } catch {
    return "";
  }
}

export function workspacePath(workspace: string): string {
  return `${WORKSPACES_PATH}/${workspace}`;
}

export function sitePath(workspace: string, site: string): string {
  return `${workspacePath(workspace)}/${site}`;
}

/** A site's shop pricing, payments and email sender. */
export function siteConfigurationPath(workspace: string, site: string): string {
  return `${sitePath(workspace, site)}/configuration`;
}

/**
 * A client workspace's own pages. The agency reserves Members and Settings as
 * site addresses. Archived sites isn't reserved, so it sits under `-`, which
 * no site address can be.
 */
export type WorkspaceTab = "overview" | "archived" | "members" | "settings";
const WORKSPACE_TABS = new Set<string>(["members", "settings"]);
const ARCHIVED_PAGE = "-/archived";

export function workspaceTabPath(workspace: string, tab: WorkspaceTab): string {
  if (tab === "overview") return workspacePath(workspace);
  return `${workspacePath(workspace)}/${tab === "archived" ? ARCHIVED_PAGE : tab}`;
}

export type WorkspaceRoute =
  | { type: "directory" }
  | { type: "team" }
  | { type: "settings" }
  | { type: "workspace"; workspaceSlug: string; tab: WorkspaceTab }
  | { type: "editor"; workspaceSlug: string; siteSlug: string }
  | { type: "site-configuration"; workspaceSlug: string; siteSlug: string }
  | { type: "invalid" };

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function workspaceRoute(pathname: string): WorkspaceRoute {
  const path = pathname.replace(/\/+$/, "");
  if (!path || path === WORKSPACES_PATH) return { type: "directory" };
  if (path === TEAM_PATH) return { type: "team" };
  if (path === SETTINGS_PATH) return { type: "settings" };
  if (!path.startsWith(`${WORKSPACES_PATH}/`)) return { type: "invalid" };

  const slugs = path.slice(WORKSPACES_PATH.length + 1).split("/");
  const [workspaceSlug, second, page] = slugs;
  if (slugPattern.test(workspaceSlug) && slugs.slice(1).join("/") === ARCHIVED_PAGE) return { type: "workspace", workspaceSlug, tab: "archived" };
  if (slugs.length > 3 || slugs.some((slug) => !slugPattern.test(slug))) return { type: "invalid" };
  if (page) return page === "configuration" && !WORKSPACE_TABS.has(second) ? { type: "site-configuration", workspaceSlug, siteSlug: second } : { type: "invalid" };
  if (!second) return { type: "workspace", workspaceSlug, tab: "overview" };
  if (WORKSPACE_TABS.has(second)) return { type: "workspace", workspaceSlug, tab: second as WorkspaceTab };
  return { type: "editor", workspaceSlug, siteSlug: second };
}
