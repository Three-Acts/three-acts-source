import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AuthUser } from "@three-acts/sdk/auth";
import type { WorkspaceCapabilities } from "@three-acts/authoring/agency";
import { ApiRequestError } from "@three-acts/sdk";
import { editorGeneration, isEditorLocked } from "../auth/editor-lock";
import { CmsBackendProvider } from "../cms/backend-context";
import { listenForAccessChecks, suspendManagement, useDashboardAgency } from "../cms/dashboard-access";
import type { ResolvedCmsBackend } from "../cms/resolve-backend";
import { WORKSPACES_PATH, siteConfigurationPath, sitePath, workspacePath, workspaceRoute, workspaceTabPath } from "../cms/workspace-paths";
import { ToastProvider } from "../components/atoms";
import type { LeaveGuard, Navigate } from "../components/dashboard";
import { CmsWorkspace } from "./cms-workspace";
import { WorkspacesDashboard, type DashboardNotice, type DirectoryWorkspace, type WorkspaceDirectory } from "./workspaces-dashboard";

/** Without the agency store everyone who can sign in opens every workspace they're listed in, and nothing else. */
const OPEN_ONLY: WorkspaceCapabilities = { open: true, manageSites: false, manageMembers: false, invite: false, editSettings: false, delete: false };

/**
 * Loads the directory without throwing. When only the list fails, `me` is kept
 * so the error state still shows notifications and the New workspace action.
 */
async function loadDirectory(cms: ResolvedCmsBackend, signal: AbortSignal): Promise<WorkspaceDirectory> {
  const [me, workspaces] = await Promise.allSettled([cms.agency.me(), cms.agency.workspaces()]);
  const storeOff = [me, workspaces].some(
    (result) => result.status === "rejected" && result.reason instanceof ApiRequestError && result.reason.status === 404 && result.reason.code === "agency_unavailable"
  );
  if (storeOff) {
    try {
      const list = await cms.listWorkspaces(signal);
      return { status: "ready", workspaces: list.map((workspace) => ({ ...workspace, capabilities: OPEN_ONLY })) };
    } catch {
      return { status: "error" };
    }
  }
  const known = me.status === "fulfilled" ? me.value : undefined;
  if (!known || workspaces.status === "rejected") return { status: "error", me: known };
  return { status: "ready", me: known, workspaces: workspaces.value };
}

/** Opening a site is scoped by immutable key, slug and user. Background
 * directory reads must not replace the connection beneath a dirty draft. */
function useSiteConnection(
  cms: ResolvedCmsBackend,
  editorId: string,
  key: string | undefined,
  slug: string | undefined,
  updateWorkspaces: (change: (current: DirectoryWorkspace[]) => DirectoryWorkspace[]) => void
) {
  const connection = useMemo(() => key && slug ? cms.openSite({ key }, { slug }, editorId) : null, [key, slug, cms, editorId]);
  const onSiteAddress = useCallback((origin: string | null) => {
    updateWorkspaces((items) => items.map((entry) => entry.key === key ? {
      ...entry, sites: entry.sites.map((item) => item.slug === slug ? { ...item, siteUrl: origin ?? undefined } : item)
    } : entry));
  }, [key, slug, updateWorkspaces]);
  return { connection, onSiteAddress };
}

export function ClientWorkspaces({
  cms,
  initialNotice,
  onScopeChange,
  onSignOut,
  user
}: {
  cms: ResolvedCmsBackend;
  /** A toast to show once the dashboard opens, e.g. after accepting an invitation. */
  initialNotice?: DashboardNotice;
  onScopeChange?: (scope: { key: string; site?: string } | undefined) => void;
  onSignOut: () => Promise<void>;
  user: AuthUser;
}) {
  const [directory, setDirectory] = useState<WorkspaceDirectory>({ status: "loading" });
  const [refreshFailed, setRefreshFailed] = useState(false);
  const request = useRef<AbortController | null>(null);
  const refused = useRef(false);
  const [route, setRoute] = useState(() => workspaceRoute(window.location.pathname));
  const [notice, setNotice] = useState<DashboardNotice | undefined>(initialNotice);
  const [restoreFocus, setRestoreFocus] = useState(false);

  const refresh = useCallback(() => {
    if (isEditorLocked()) return;
    request.current?.abort();
    const controller = new AbortController();
    const generation = editorGeneration();
    request.current = controller;
    void loadDirectory(cms, controller.signal).then((loaded) => {
      if (controller.signal.aborted || generation !== editorGeneration() || isEditorLocked()) return;
      const suspend = refused.current;
      if (loaded.status === "ready") refused.current = false;
      setRefreshFailed(loaded.status === "error");
      setDirectory((current) => {
        if (current.status !== "ready" || loaded.status === "ready") return loaded;
        return suspend ? suspendManagement(current) : current;
      });
    });
  }, [cms]);

  const refreshAfterRefusal = useCallback(() => {
    if (refused.current || isEditorLocked()) return;
    refused.current = true;
    refresh();
  }, [refresh]);
  const agency = useDashboardAgency(cms.agency, refreshAfterRefusal);

  useEffect(() => {
    refresh();
    const stop = listenForAccessChecks(refresh, refreshAfterRefusal);
    return () => {
      request.current?.abort();
      stop();
    };
  }, [refresh, refreshAfterRefusal]);

  // A tab with unsaved changes (Settings) holds every move inside the dashboard until the person decides.
  const leaveGuard = useRef<LeaveGuard | null>(null);
  const shownPath = useRef(window.location.pathname);
  const setLeaveGuard = useCallback((guard: LeaveGuard | null) => {
    leaveGuard.current = guard;
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const target = window.location.pathname;
      const go = () => {
        if (window.location.pathname !== target) window.history.pushState(null, "", target);
        shownPath.current = target;
        setRoute(workspaceRoute(target));
      };
      // Back and Forward have already moved the address: put it back while the tab asks.
      if (leaveGuard.current?.(go)) {
        window.history.pushState(null, "", shownPath.current);
        return;
      }
      go();
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  /** Moves within the dashboard without reloading. Opening a site is a full page load instead, so the editor's guards cover leaving it. */
  const navigate = useCallback<Navigate>((href, options) => {
    if (href === window.location.pathname) return;
    const go = () => {
      if (options?.replace) window.history.replaceState(null, "", href);
      else window.history.pushState(null, "", href);
      shownPath.current = href;
      setRoute(workspaceRoute(href));
      window.scrollTo(0, 0);
    };
    if (!leaveGuard.current?.(go)) go();
  }, []);

  const workspaces = directory.status === "ready" ? directory.workspaces : undefined;
  const workspaceSlug = "workspaceSlug" in route ? route.workspaceSlug : undefined;
  // After the first lookup, bind the open route to its immutable workspace.
  // A rename elsewhere must not hand a draft to whoever now holds the slug.
  const [bound, setBound] = useState<{ slug: string; key: string }>();
  const workspace = workspaceSlug ? workspaces?.find((entry) =>
    bound?.slug === workspaceSlug ? entry.key === bound.key : entry.slug === workspaceSlug) : undefined;
  if (workspace && bound?.slug !== workspace.slug) setBound({ slug: workspace.slug, key: workspace.key });
  if (!workspaceSlug && bound) setBound(undefined);
  const site = route.type === "editor" ? workspace?.sites.find(({ slug }) => slug === route.siteSlug) : undefined;
  const key = workspace?.key;
  const siteSlug = site?.slug;

  // An address that doesn't lead anywhere (deleted, renamed, no access) falls
  // back to the nearest page that exists. The route changes while rendering,
  // so the missing page never paints; the address bar follows in the effect.
  const [fallbackAddress, setFallbackAddress] = useState<{ href: string }>();
  const me = directory.me;
  const fallback: { href: string; notice: DashboardNotice } | undefined = !workspaces || isEditorLocked() ? undefined
    : route.type === "invalid" || (workspaceSlug && !workspace) ? { href: WORKSPACES_PATH, notice: "workspace-unavailable" }
    : (route.type === "team" && !me?.capabilities.viewTeam) || (route.type === "settings" && !me?.capabilities.viewSettings) ? { href: WORKSPACES_PATH, notice: "page-unavailable" }
    : route.type === "site-configuration" && workspace && !workspace.sites.some(({ slug }) => slug === route.siteSlug) ? { href: workspacePath(workspace.slug), notice: "site-unavailable" }
    : route.type === "editor" && workspace && !site ? { href: workspacePath(workspace.slug), notice: "site-unavailable" }
    : undefined;
  if (fallback) {
    setRoute(workspaceRoute(fallback.href));
    setNotice(fallback.notice);
    setFallbackAddress({ href: fallback.href });
  } else if (workspace && workspace.slug !== workspaceSlug && !isEditorLocked() && "workspaceSlug" in route) {
    setRoute({ ...route, workspaceSlug: workspace.slug });
    const href = route.type === "editor" ? sitePath(workspace.slug, route.siteSlug)
      : route.type === "site-configuration" ? siteConfigurationPath(workspace.slug, route.siteSlug) : workspaceTabPath(workspace.slug, route.tab);
    setFallbackAddress({ href });
  }
  useEffect(() => {
    if (!fallbackAddress) return;
    window.history.replaceState(null, "", fallbackAddress.href);
    shownPath.current = fallbackAddress.href;
  }, [fallbackAddress]);

  function selectSite(slug: string, siteSlug: string): void {
    // Keep the browser's Back entry for the workspace. The editor already
    // guards this switch and remounts the data connection for the new site.
    window.history.replaceState(null, "", sitePath(slug, siteSlug));
    shownPath.current = sitePath(slug, siteSlug);
    setRoute({ type: "editor", workspaceSlug: slug, siteSlug });
    setRestoreFocus(true);
  }

  const updateWorkspaces = useCallback((change: (current: DirectoryWorkspace[]) => DirectoryWorkspace[]) => {
    setDirectory((current) => current.status === "ready" ? { ...current, workspaces: change(current.workspaces) } : current);
  }, []);
  const { connection, onSiteAddress } = useSiteConnection(cms, user.id, key, siteSlug, updateWorkspaces);
  const noticeShown = useCallback(() => setNotice(undefined), []);
  useEffect(() => {
    onScopeChange?.(key ? { key, site: siteSlug } : undefined);
  }, [key, siteSlug, onScopeChange]);

  if (connection && workspace && site) {
    return (
      <CmsBackendProvider key={sitePath(workspace.key, site.slug)} {...connection} site={site} workspace={workspace} onSiteAddress={onSiteAddress} agency={agency} capabilities={workspace.capabilities}>
        <CmsWorkspace
          loadFeatures={connection.loadFeatures}
          onOpenWorkspace={() => {
            // Let the navigation guard commit its save or discard before unload.
            window.setTimeout(() => window.location.assign(workspacePath(workspace.slug)), 0);
          }}
          onSignOut={onSignOut}
          user={user}
          siteSwitcher={{
            autoFocus: restoreFocus,
            onAllWorkspaces: () => window.setTimeout(() => window.location.assign(WORKSPACES_PATH), 0),
            onChange: (slug) => selectSite(workspace.slug, slug),
            onNewSite: workspace.capabilities.manageSites && workspace.setup?.allowed !== false ? () => window.setTimeout(() => window.location.assign(`${workspacePath(workspace.slug)}#new-site`), 0) : undefined,
            sites: workspace.sites
          }}
        />
      </CmsBackendProvider>
    );
  }

  return (
    <ToastProvider>
      <WorkspacesDashboard
        agency={agency}
        directory={directory}
        navigate={navigate}
        notice={notice}
        onLeaveGuard={setLeaveGuard}
        onNoticeShown={noticeShown}
        onRetry={() => {
          setDirectory((current) => current.status === "ready" ? current : { status: "loading", me: current.me });
          refresh();
        }}
        refreshFailed={refreshFailed && directory.status === "ready"}
        onSignOut={onSignOut}
        updateWorkspaces={updateWorkspaces}
        tab={route.type === "team" || route.type === "settings" ? route.type : undefined}
        user={user}
        configuring={route.type === "site-configuration" ? route.siteSlug : undefined}
        workspaceSlug={workspaceSlug}
        workspaceTab={route.type === "workspace" ? route.tab : "overview"}
      />
    </ToastProvider>
  );
}
