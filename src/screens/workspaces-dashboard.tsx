import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRightIcon, ArrowsClockwiseIcon, CopyIcon, ImageIcon, GlobeIcon, PencilLineIcon, PlusIcon, SlidersHorizontalIcon, TrashIcon, UserIcon, UsersIcon } from "@phosphor-icons/react";
import type { AuthUser } from "@three-acts/sdk/auth";
import type { MeView, WorkspaceCapabilities } from "@three-acts/authoring/agency";
import type { AgencyClient } from "../cms/agency-client";
import { copyText } from "../lib/copy-text";
import { siteThumbnail } from "../lib/site-thumbnail";
import { websiteHost } from "../lib/format";
import type { ClientSite, ClientWorkspace } from "../cms/resolve-backend";
import { SETTINGS_PATH, TEAM_PATH, WORKSPACES_PATH, sitePath, workspacePath, workspaceTabPath, type WorkspaceTab } from "../cms/workspace-paths";
import { Button, ConfirmDialog } from "../components/atoms";
import { SiteFeaturesDialog } from "../components/dashboard/site-features-dialog";
import { ProjectSharing } from "../components/dashboard/project-sharing";
import {
  CardMenu,
  DashboardAccountMenu,
  DashboardTopBar,
  DirectoryCard,
  DirectoryCardSkeleton,
  PageHeader,
  WorkspaceCounts,
  EmptyState,
  InviteMemberDialog,
  KEPT_COPY,
  MemberRowSkeleton,
  MemberTable,
  NewProjectDialog,
  NewSiteDialog,
  NewWorkspaceDialog,
  NotificationsPopover,
  RenameProjectDialog,
  RenameWorkspaceDialog,
  SettingsSkeleton,
  linkClick,
  useActionToasts,
  useDialog,
  useInvitationToasts,
  memberInvitationSentCopy,
  type DirectoryView,
  type LeaveGuard,
  type Navigate
} from "../components/dashboard";
import { TeamTab } from "./team-tab";
import { WorkspaceMembersTab } from "./workspace-members-tab";
import { WorkspaceSettingsTab } from "./workspace-settings-tab";

// Settings uses the editor's field controls, so it loads with them rather than with the first screen.
const AgencySettingsTab = lazy(() => import("./agency-settings-tab"));

/** A workspace as the dashboard shows it. Without the agency store only `open` is ever allowed. */
export type DirectoryWorkspace = ClientWorkspace & { logoUrl?: string; memberCount?: number; capabilities: WorkspaceCapabilities & { editorAccess?: true } };

export type WorkspaceDirectory =
  /** `me` is set when the agency store is on: roles, notifications and management. A retry keeps it while the list reloads. */
  | { status: "loading"; me?: MeView }
  | { status: "error"; me?: MeView }
  | { status: "ready"; me?: MeView; workspaces: DirectoryWorkspace[] };

/** Why the dashboard was opened instead of the address that was asked for. */
export type DashboardNotice = "workspace-unavailable" | "site-unavailable" | "page-unavailable" | { joined: string };

/** The agency's own tabs beside Dashboard. */
export type AgencyTab = "team" | "settings";

type DashboardProps = {
  agency: AgencyClient;
  directory: WorkspaceDirectory;
  /** Set inside a client workspace. */
  workspaceSlug?: string;
  /** Which of the workspace's pages is open: its sites, its members or its settings. */
  workspaceTab: WorkspaceTab;
  /** Set on the agency's Team or Settings tab. */
  tab?: AgencyTab;
  navigate: Navigate;
  /** A tab with unsaved changes holds navigation until the person decides. */
  onLeaveGuard: (guard: LeaveGuard | null) => void;
  notice?: DashboardNotice;
  onNoticeShown: () => void;
  onRetry: () => void;
  refreshFailed?: boolean;
  onSignOut: () => Promise<void>;
  /** Applies a change the API confirmed to the loaded directory. */
  updateWorkspaces: (change: (workspaces: DirectoryWorkspace[]) => DirectoryWorkspace[]) => void;
  user: AuthUser;
};

const VIEW_KEY = "three-acts:directory-view";
const byName = new Intl.Collator("en", { sensitivity: "base", numeric: true });
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function storedView(): DirectoryView {
  try {
    return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
}

function matches(query: string, ...terms: (string | undefined)[]): boolean {
  const needle = query.trim().toLowerCase();
  return !needle || terms.some((term) => term?.toLowerCase().includes(needle));
}

/** The workspaces dashboard and, inside a client workspace, its sites. */
export function WorkspacesDashboard({ agency, directory, navigate, notice, onLeaveGuard, onNoticeShown, onRetry, onSignOut, refreshFailed, tab, updateWorkspaces, user, workspaceSlug, workspaceTab }: DashboardProps) {
  const me = directory.me;
  const workspaces = useMemo(
    () => directory.status === "ready" ? [...directory.workspaces].sort((a, b) => byName.compare(a.name, b.name)) : [],
    [directory]
  );
  const workspace = workspaceSlug ? workspaces.find(({ slug }) => slug === workspaceSlug) : undefined;
  const canCreateWorkspace = Boolean(me?.capabilities.manageWorkspaces);
  const canAddSiteHere = Boolean(workspace?.capabilities.manageSites);
  const retryScope = JSON.stringify([canCreateWorkspace, workspace?.key, workspaces.map(({ key, capabilities }) => [key, capabilities])]);
  const { toast, settled, failure, failed: actionFailed } = useActionToasts(retryScope);
  const invitationToasts = useInvitationToasts(agency, Boolean(workspace?.capabilities.invite));
  const [unread, setUnread] = useState(me?.unreadNotifications ?? 0);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<DirectoryView>(storedView);
  const [stagingPreview, setStagingPreview] = useState<string>();
  const [refresh, setRefresh] = useState(0);
  const [siteRefresh, setSiteRefresh] = useState<Record<string, number>>({});
  useEffect(() => {
    // Recheck deployment aliases when returning from a build or publish.
    const onFocus = () => {
      const now = Date.now();
      setRefresh(previous => now - previous >= 30_000 ? now : previous);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);
  const newWorkspace = useDialog(canCreateWorkspace);
  const canAddSite = canAddSiteHere && workspace?.setup?.allowed !== false;
  const newSite = useDialog<string>(canAddSite);
  const newProject = useDialog(canAddSiteHere);
  const renameProject = useDialog<{ key: string; name: string }>(canAddSiteHere);
  const inviteDialog = useDialog(Boolean(workspace?.capabilities.invite));
  const renameDialog = useDialog<DirectoryWorkspace>();
  const deleteDialog = useDialog<DirectoryWorkspace>();
  const removeDialog = useDialog<ClientSite>(canAddSiteHere);
  const featureDialog = useDialog<{ workspaceKey: string; site: ClientSite }>(canAddSiteHere);
  const renaming = workspaces.find(({ key }) => key === renameDialog.subject?.key);
  const deleting = workspaces.find(({ key }) => key === deleteDialog.subject?.key);
  if (renameDialog.open && !renaming?.capabilities.editSettings) renameDialog.hide();
  if (deleteDialog.open && !deleting?.capabilities.delete) deleteDialog.hide();
  const removing = removeDialog.subject;

  const retryFocused = useRef(false);
  useEffect(() => {
    if (refreshFailed || !retryFocused.current) return;
    retryFocused.current = false;
    if (document.activeElement === document.body) document.querySelector<HTMLElement>("main h1")?.focus();
  }, [refreshFailed]);

  // Fresh data from the server resets the unread count; opening another workspace clears the search.
  const [unreadFrom, setUnreadFrom] = useState(me);
  if (unreadFrom !== me) {
    setUnreadFrom(me);
    setUnread(me?.unreadNotifications ?? 0);
  }
  const [queryFor, setQueryFor] = useState(workspaceSlug);
  if (queryFor !== workspaceSlug) {
    setQueryFor(workspaceSlug);
    setQuery("");
  }
  // A site's switcher sends "New site" here as `#new-site`: open the dialog once
  // the workspace has loaded, and drop the hash so a reload doesn't reopen it.
  const showNewSite = newSite.show;
  useEffect(() => {
    if (window.location.hash !== "#new-site" || directory.status !== "ready") return;
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    if (canAddSite) showNewSite();
  }, [canAddSite, directory.status, showNewSite]);
  // Each notice toasts once, even when React runs the effect twice in development.
  const shownNotice = useRef<DashboardNotice>(undefined);
  useEffect(() => {
    if (!notice) {
      shownNotice.current = undefined;
      return;
    }
    if (shownNotice.current === notice) return;
    shownNotice.current = notice;
    toast.push(typeof notice === "object"
      ? { tone: "success", title: `You’ve joined ${notice.joined}` }
      : notice === "workspace-unavailable"
        ? { tone: "warning", emphasis: "tinted", title: "That workspace isn’t available", description: "It may have been deleted, or you no longer have access. Ask your agency admin if you need it." }
        : notice === "site-unavailable"
          ? { tone: "warning", emphasis: "tinted", title: "That site isn’t available", description: "It may have been removed, or you no longer have access. Ask your agency admin if you need it." }
          : { tone: "warning", emphasis: "tinted", title: "That page isn’t available", description: "Only your agency’s team can open it. Ask your agency admin if you need it." });
    onNoticeShown();
  }, [notice, onNoticeShown, toast]);

  function chooseView(next: DirectoryView) {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Private mode: the choice lasts for this visit.
    }
  }

  const loading = directory.status === "loading";
  const failed = directory.status === "error";

  const replace = (next: DirectoryWorkspace) => updateWorkspaces((current) => current.map((item) => item.key === next.key ? { ...item, ...next } : item));

  const [retrying, setRetrying] = useState<string>();
  function showSetup(next: DirectoryWorkspace, slug: string) {
    replace(next);
    const site = next.sites.find(s => s.slug === slug);
    if (!site?.hosting) return false;
    if (site.hosting.state === "ready") {
      toast.push({ tone: "success", title: site.name + " connected", description: "GitHub is linked. Vercel is building the website and staging site.", duration: 6500 });
    } else if (site.hosting.state === "reconcile") {
      toast.push({ tone: "warning", title: "Website saved. Hosting needs review.", description: "Ask your agency to check the last provider request before continuing.", duration: 9000 });
    } else {
      toast.push({ tone: "warning", title: "Website saved. Setup paused at " + site.hosting.step + ".", description: "Choose Retry setup in the site menu to continue.", duration: 9000 });
    }
    return true;
  }

  async function resume(target: DirectoryWorkspace, site: ClientSite) {
    if (!agency.retrySetup || retrying) return;
    setRetrying(site.slug);
    try {
      showSetup(await agency.retrySetup(target.key, site.slug), site.slug);
    } catch {
      failure("Setup couldn’t resume", () => void resume(target, site), "Refresh this workspace to check the latest status.");
    } finally {
      setRetrying(undefined);
    }
  }

  async function deleteWorkspace(target: DirectoryWorkspace) {
    try {
      await agency.deleteWorkspace(target.key);
      settled(`${target.name} couldn’t be deleted`);
      updateWorkspaces((current) => current.filter(({ key }) => key !== target.key));
      if (workspaceSlug === target.slug) {
        // Unsaved settings of a deleted workspace have nowhere to go.
        onLeaveGuard(null);
        navigate(WORKSPACES_PATH, { replace: true });
      }
      toast.push({ tone: "success", title: `${target.name} deleted`, duration: 5000 });
    } catch (error) {
      actionFailed(`${target.name} couldn’t be deleted`, error, () => void deleteWorkspace(target));
    }
  }

  async function removeSite(target: DirectoryWorkspace, site: ClientSite) {
    try {
      replace(await agency.removeSite(target.key, site.slug));
      settled(`${site.name} couldn’t be removed`);
      toast.push({ tone: "success", title: `${site.name} removed`, duration: 5000 });
    } catch (error) {
      actionFailed(`${site.name} couldn’t be removed`, error, () => void removeSite(target, site));
    }
  }

  async function copyAddress(siteUrl: string) {
    if (await copyText(siteUrl)) {
      settled("The address couldn’t be copied");
      toast.push({ tone: "success", title: "Website address copied", description: siteUrl, duration: 4000 });
    } else failure("The address couldn’t be copied", () => void copyAddress(siteUrl), `Try again, or select and copy it: ${siteUrl}`);
  }

  const name = me?.person.name ?? user.name;
  const topBar = (
    <DashboardTopBar
      activeTab={tab ?? (workspaceSlug ? workspaceTab : "dashboard")}
      end={(
        <>
          {me ? <NotificationsPopover agency={agency} navigate={navigate} onUnreadChange={setUnread} unread={unread} /> : null}
          <DashboardAccountMenu email={me?.person.email ?? user.email} name={name} onSignOut={onSignOut} />
        </>
      )}
      homeHref={WORKSPACES_PATH}
      navigate={navigate}
      tabs={workspaceSlug
        ? (["overview", "members", "settings"] as const).map((id) => ({ id, label: id === "overview" ? "Overview" : id === "members" ? "Members" : "Settings", href: workspaceTabPath(workspaceSlug, id) }))
        : [
          { id: "dashboard", label: "Dashboard", href: WORKSPACES_PATH },
          ...(me?.capabilities.viewTeam ? [{ id: "team", label: "Team", href: TEAM_PATH }] : []),
          ...(me?.capabilities.viewSettings ? [{ id: "settings", label: "Settings", href: SETTINGS_PATH }] : [])
        ]}
    />
  );

  const skeletons = (
    <ul aria-busy="true" aria-label={workspaceSlug ? "Loading sites" : "Loading workspaces"} className={listClass(view)}>
      {Array.from({ length: 6 }, (_, index) => <DirectoryCardSkeleton key={index} view={view} />)}
    </ul>
  );

  let content: ReactNode;
  if (tab) {
    const title = tab === "team" ? "Team" : "Settings";
    // The tabs load their own data once `me` says what the person can do.
    content = me && tab === "team" ? (
      <TeamTab agency={agency} me={me} workspaces={workspaces.map(({ key, logoUrl, name, sites }) => ({ key, logoUrl, name, siteCount: sites.length }))} />
    ) : me ? (
      <Suspense fallback={<><PageHeader description={me.agency.name} kind="tab" title={title} /><SettingsSkeleton /></>}>
        <AgencySettingsTab agency={agency} me={me} onLeaveGuard={onLeaveGuard} />
      </Suspense>
    ) : failed ? (
      <>
        <PageHeader kind="tab" title={title} />
        <EmptyState action={<Button onClick={onRetry}>Try again</Button>} description="Check your connection and try again. Nothing you’ve saved is affected." icon="warning-circle" title={tab === "team" ? "The team couldn’t load" : "Settings couldn’t load"} />
      </>
    ) : (
      <>
        <PageHeader kind="tab" title={title} />
        {tab === "team"
          ? <MemberTable detailLabel="Workspaces" label="Team">{Array.from({ length: 5 }, (_, index) => <MemberRowSkeleton key={index} />)}</MemberTable>
          : <SettingsSkeleton />}
      </>
    );
  } else if (workspaceSlug && workspaceTab === "members") {
    content = workspace ? (
      <WorkspaceMembersTab
        agency={agency}
        key={workspace.key}
        navigate={navigate}
        onMemberCount={(memberCount) => updateWorkspaces((current) => current.map((item) => item.key === workspace.key ? { ...item, memberCount } : item))}
        workspace={workspace}
      />
    ) : (
      <>
        <PageHeader kind="tab" mark={failed ? undefined : {}} title="Members" />
        {failed ? (
          <EmptyState action={<Button onClick={onRetry}>Try again</Button>} description="Check your connection and try again. Nothing you’ve saved is affected." icon="warning-circle" title="Members couldn’t load" />
        ) : (
          <MemberTable detailLabel="Last active" label="Members">{Array.from({ length: 4 }, (_, index) => <MemberRowSkeleton key={index} />)}</MemberTable>
        )}
      </>
    );
  } else if (workspaceSlug && workspaceTab === "settings") {
    content = (
      <WorkspaceSettingsTab
        agency={agency}
        failed={failed}
        key={workspace?.key ?? "loading"}
        navigate={navigate}
        onDelete={(target) => deleteDialog.show(target)}
        onLeaveGuard={onLeaveGuard}
        onRetry={onRetry}
        onSaved={replace}
        workspace={workspace}
      />
    );
  } else if (workspaceSlug) {
    const sections = workspace ? siteSections(workspace, query) : [];
    const legacyProjects = new Map(workspace?.projects?.filter(({ legacy }) => legacy).map((project) => [project.key, project]));
    const showStandaloneHeading = Boolean(workspace?.projects?.some(({ legacy }) => !legacy));
    const canManageProjects = canAddSiteHere && workspace?.projects !== undefined;
    const hasSitesOrProjects = Boolean(workspace?.sites.length || workspace?.projects?.length);
    const searchLabel = workspace?.projects === undefined ? "Find a site" : "Find a site or project";
    content = (
      <>
        <PageHeader
          actions={canAddSite || loading || workspace?.capabilities.invite ? (
            <>
              {workspace?.capabilities.invite ? <Button className="px-2" onClick={() => inviteDialog.show()}><UserIcon aria-hidden="true" size={13} />Invite</Button> : null}
              {canManageProjects ? <Button className="px-2" onClick={() => newProject.show()}><PlusIcon aria-hidden="true" size={13} />New project</Button> : null}
              {canAddSite || loading ? <Button disabled={loading} onClick={() => newSite.show()} className="px-2" variant="primary"><PlusIcon aria-hidden="true" size={13} />New site</Button> : null}
            </>
          ) : null}
          description={workspace ? <WorkspaceCounts members={workspace.memberCount} sites={workspace.sites.length} /> : undefined}
          kind="directory"
          loading={loading}
          mark={{ name: workspace?.name, src: workspace?.logoUrl }}
          search={(loading || hasSitesOrProjects) ? { label: searchLabel, placeholder: searchLabel, query, onQuery: setQuery, view, onView: chooseView } : undefined}
          title={workspace?.name}
        />
        {loading ? skeletons : failed ? (
          <EmptyState action={<Button onClick={onRetry}>Try again</Button>} description="Check your connection and try again. Nothing you’ve saved is affected." icon="warning-circle" title="Sites couldn’t load" />
        ) : workspace && !hasSitesOrProjects ? (
          canAddSite
            ? <EmptyState action={<Button onClick={() => newSite.show()} variant="primary"><PlusIcon aria-hidden="true" size={13} />New site</Button>} description="Each site keeps its own content, media and publishing. Add one, then invite the people who’ll edit it." icon="monitor" title="Add the first site" />
            : <EmptyState description={`Sites added to ${workspace.name} appear here. Ask your agency admin if you’re expecting one.`} icon="monitor" title="No sites yet" />
        ) : workspace && !sections.length ? (
          <EmptyState action={<Button onClick={() => setQuery("")}>Clear search</Button>} description={<>Nothing matches “{query.trim()}”. Search by name or website address.</>} icon="magnifying-glass" title="No results" />
        ) : workspace ? (
          sections.map(({ project, sites }) => (
            <section
              aria-label={project?.name ?? (showStandaloneHeading ? "Standalone sites" : undefined)}
              className="flex flex-col gap-3"
              key={project ? `project:${project.key}` : "sites"}
            >
              {project ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="m-0 text-ui-lg font-semibold">{project.name}</h2>
                  {canManageProjects ? (
                    <div className="flex items-center gap-2">
                      {project.sharing && agency.projectSharing ? (
                        <ProjectSharing key={workspace.key} load={agency.projectSharing} project={project} workspace={workspace} />
                      ) : null}
                      <Button aria-label={`Rename project ${project.name}`} className="px-2" onClick={() => renameProject.show(project)}>
                        <PencilLineIcon aria-hidden="true" size={13} />Rename
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : showStandaloneHeading ? <h2 className="m-0 text-ui-lg font-semibold">Standalone sites</h2> : null}
              {sites.length === 0 && project ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-cms-lg border border-cms-line-strong bg-cms-surface px-3 py-2">
                  <p className="m-0 text-ui text-cms-subtle">{query.trim() ? "No matching sites in this project." : "No sites in this project yet."}</p>
                  {canAddSite && !project.legacy ? <Button aria-label={`Add site to ${project.name}`} onClick={() => newSite.show(project.key)}>Add site</Button> : null}
                </div>
              ) : (
                <ul aria-label={`Sites in ${project?.name ?? workspace.name}`} className={listClass(view)}>
                  {sites.map((site) => {
                    const href = sitePath(workspace.slug, site.slug);
                    const thumbnail = siteThumbnail(site, stagingPreview === href, Math.max(refresh, siteRefresh[href] ?? 0));
                    const legacyProject = legacyProjects.get(site.projectKey ?? site.slug);
                    return (
                      <DirectoryCard
                        detail={thumbnail.staging && thumbnail.siteUrl ? "Staging · " + websiteHost(thumbnail.siteUrl) : retrying === site.slug || site.hosting?.state === "working" ? "Setting up hosting…" : site.hosting?.state === "reconcile" ? "Hosting needs review" : site.hosting?.state === "failed" ? "Setup paused · " + site.hosting.step : site.siteUrl ? websiteHost(site.siteUrl) : "CMS only"}
                        href={href}
                        key={site.slug}
                        kind="site"
                        menu={(
                          <CardMenu
                            items={[
                              { label: "Open CMS", icon: <ArrowRightIcon aria-hidden="true" size={13} />, onSelect: () => window.location.assign(href) },
                              ...(canAddSite && site.hosting?.state === "failed" ? [{ label: "Retry setup", icon: <ArrowRightIcon aria-hidden="true" size={13} />, disabled: Boolean(retrying), onSelect: () => void resume(workspace, site) }] : []),
                              ...(site.hosting?.repository ? [{ label: "Open GitHub repository", icon: <GlobeIcon aria-hidden="true" size={13} />, onSelect: () => window.open(site.hosting?.repository, "_blank", "noopener") }] : []),
                              ...(site.hosting?.stagingUrl && site.hosting.state === "ready" ? [{ label: "Visit staging", icon: <GlobeIcon aria-hidden="true" size={13} />, onSelect: () => window.open(site.hosting?.stagingUrl, "_blank", "noopener") }] : []),
                              ...(thumbnail.canSwitch ? [{ label: thumbnail.staging ? "Show main thumbnail" : "Show staging thumbnail", icon: <ImageIcon aria-hidden="true" size={13} />, onSelect: () => setStagingPreview(thumbnail.staging ? undefined : href) }] : []),
                              ...(thumbnail.generated ? [{ label: "Refresh thumbnail", icon: <ArrowsClockwiseIcon aria-hidden="true" size={13} />, onSelect: () => { const now = Date.now(); setSiteRefresh(current => ({ ...current, [href]: now })); } }] : []),
                              { label: "Visit website", icon: <GlobeIcon aria-hidden="true" size={13} />, disabled: !site.siteUrl, onSelect: () => site.siteUrl && window.open(site.siteUrl, "_blank", "noopener") },
                              { label: "Copy website address", icon: <CopyIcon aria-hidden="true" size={13} />, disabled: !site.siteUrl, onSelect: () => site.siteUrl && void copyAddress(site.siteUrl) },
                              { label: "Site settings", icon: <SlidersHorizontalIcon aria-hidden="true" size={13} />, onSelect: () => window.location.assign(`${href}#site-settings`) },
                              ...(canAddSiteHere ? [{ label: "Manage capabilities…", icon: <SlidersHorizontalIcon aria-hidden="true" size={13} />, onSelect: () => featureDialog.show({ workspaceKey: workspace.key, site }) }] : []),
                              ...(canManageProjects && legacyProject ? [{ label: "Rename project…", icon: <PencilLineIcon aria-hidden="true" size={13} />, onSelect: () => renameProject.show(legacyProject) }] : []),
                              ...(workspace.capabilities.manageSites ? [{ label: "Remove site…", icon: <TrashIcon aria-hidden="true" size={13} />, danger: true, onSelect: () => removeDialog.show(site) }] : [])
                            ]}
                            label={`${site.name} actions`}
                          />
                        )}
                        name={site.name}
                        previewImageUrl={thumbnail.src}
                        siteUrl={thumbnail.siteUrl}
                        view={view}
                      />
                    );
                  })}
                </ul>
              )}
            </section>
          ))
        ) : null}
      </>
    );
  } else {
    const shown = workspaces.filter((item) => matches(query, item.name, item.slug, ...item.sites.flatMap((site) => [site.name, site.siteUrl])));
    const empty = directory.status === "ready" && !workspaces.length;
    content = (
      <>
        <PageHeader
          actions={canCreateWorkspace || (loading && !me) ? (
            <Button disabled={loading} onClick={() => newWorkspace.show()} className="px-2" variant="primary"><PlusIcon aria-hidden="true" size={13} />New workspace</Button>
          ) : null}
          kind="directory"
          loading={loading}
          search={!failed && !empty ? { label: "Find a workspace", placeholder: "Find a workspace", query, onQuery: setQuery, view, onView: chooseView } : undefined}
          title="Workspaces"
        />
        {loading ? skeletons : failed ? (
          <EmptyState action={<Button onClick={onRetry}>Try again</Button>} description="Check your connection and try again. Nothing you’ve saved is affected." icon="warning-circle" title="Workspaces couldn’t load" />
        ) : empty ? (
          canCreateWorkspace
            ? <EmptyState action={<Button onClick={() => newWorkspace.show()} variant="primary"><PlusIcon aria-hidden="true" size={13} />New workspace</Button>} description="A workspace groups one client’s websites and the people who edit them." icon="folder-simple-plus" title="Create your first client workspace" />
            : <EmptyState description="Ask your agency admin to add you. Workspaces you’re added to appear here." icon="lock" title="You’re not in a client workspace yet" />
        ) : !shown.length ? (
          <EmptyState action={<Button onClick={() => setQuery("")}>Clear search</Button>} description={<>Nothing matches “{query.trim()}”. Check the spelling, or search by a site name or website address.</>} icon="magnifying-glass" title="No matching workspaces" />
        ) : (
          <ul aria-label="Workspaces" className={listClass(view)}>
            {shown.map((item) => {
              const href = workspacePath(item.slug);
              const items = [
                { label: "Open workspace", icon: <ArrowRightIcon aria-hidden="true" size={13} />, onSelect: () => navigate(href) },
                ...(item.capabilities.editSettings ? [{ label: "Rename", icon: <PencilLineIcon aria-hidden="true" size={13} />, onSelect: () => renameDialog.show(item) }] : []),
                // Members and Settings open for everyone who can open the workspace; editors see them read-only.
                { label: "Members", icon: <UsersIcon aria-hidden="true" size={13} />, onSelect: () => navigate(workspaceTabPath(item.slug, "members")) },
                { label: "Workspace settings", icon: <SlidersHorizontalIcon aria-hidden="true" size={13} />, onSelect: () => navigate(workspaceTabPath(item.slug, "settings")) },
                ...(item.capabilities.delete ? [{ label: "Delete workspace…", icon: <TrashIcon aria-hidden="true" size={13} />, danger: true, onSelect: () => deleteDialog.show(item) }] : [])
              ];
              return (
                <DirectoryCard
                  detail={plural(item.sites.length, "site", "sites")}
                  href={href}
                  key={item.key}
                  kind="workspace"
                  logoUrl={item.logoUrl}
                  menu={<CardMenu items={items} label={`${item.name} actions`} />}
                  name={item.name}
                  onOpen={linkClick(href, navigate)}
                  tiles={item.sites.map((site) => siteThumbnail(site, false, refresh).src)}
                  view={view}
                />
              );
            })}
          </ul>
        )}
      </>
    );
  }

  return (
    <div className="flex h-dvh flex-col bg-cms-bg text-cms-text">
      {topBar}
      <main className="min-h-0 flex-1 overflow-y-auto">
        {/* Content-box sizing: the 1030px cap excludes the padding, and auto width keeps it inside narrow screens. */}
        <div className="mx-auto flex max-w-directory flex-col gap-6 px-6 py-12 box-content">
          {refreshFailed ? (
            <div className="flex items-center gap-3 text-ui text-cms-muted" role="alert">
              We couldn’t check your current access.
              <Button data-access-retry="" onClick={onRetry} onFocus={() => { retryFocused.current = true; }}>Try again</Button>
            </div>
          ) : null}
          {content}
        </div>
      </main>

      <NewWorkspaceDialog
        create={async (input) => {
          const created = await agency.createWorkspace(input);
          settled(`${input.name} couldn’t be created`);
          updateWorkspaces((current) => [...current, created]);
          navigate(workspacePath(created.slug));
          toast.push({ tone: "success", title: `${created.name} is ready`, description: "Add its first site to start editing.", duration: 6000 });
        }}
        key={`new-workspace-${newWorkspace.key}`}
        onClose={newWorkspace.hide}
        onFailure={(entered, retry) => failure(`${entered} couldn’t be created`, retry, KEPT_COPY)}
        open={newWorkspace.open}
      />
      {workspace?.capabilities.manageSites && workspace.projects !== undefined ? (
        <>
          <NewProjectDialog
            create={async (input) => {
              replace(await agency.createProject(workspace.key, input));
              settled(`${input.name} couldn’t be created`);
              toast.push({ tone: "success", title: `${input.name} created`, duration: 5000 });
            }}
            key={`new-project-${workspace.key}-${newProject.key}`}
            onClose={newProject.hide}
            onFailure={(name, retry) => failure(`${name} couldn’t be created`, retry, KEPT_COPY)}
            open={newProject.open}
          />
          <RenameProjectDialog
            current={renameProject.subject?.name ?? ""}
            key={`rename-project-${workspace.key}-${renameProject.key}`}
            onClose={renameProject.hide}
            onFailure={(retry) => renameProject.subject && failure(`${renameProject.subject.name} couldn’t be renamed`, retry, KEPT_COPY)}
            open={renameProject.open}
            rename={async (name) => {
              const project = renameProject.subject;
              if (!project) return;
              replace(await agency.renameProject(workspace.key, project.key, { name }));
              settled(`${project.name} couldn’t be renamed`);
              toast.push({ tone: "success", title: `Project renamed to ${name}`, duration: 5000 });
            }}
          />
        </>
      ) : null}
      {workspace ? (
        <NewSiteDialog
          availability={agency.availability}
          create={async (input) => {
            const next = await agency.createSite(workspace.key, input);
            if (showSetup(next, input.slug)) return;
            settled(`${input.name} couldn’t be created`);
            toast.push({ tone: "success", title: `${input.name} added`, description: "Open it to start adding content.", duration: 6000 });
          }}
          initialProjectKey={newSite.subject}
          key={`new-site-${workspace.key}-${newSite.key}`}
          onClose={newSite.hide}
          onFailure={(entered, retry) => failure(`${entered} couldn’t be created`, retry, KEPT_COPY)}
          open={newSite.open}
          projects={workspace.projects}
          workspace={workspace}
        />
      ) : null}
      {workspace?.capabilities.manageSites && featureDialog.subject?.workspaceKey === workspace.key ? (
        <SiteFeaturesDialog
          agency={agency}
          key={`site-features-${workspace.key}-${featureDialog.key}`}
          onClose={featureDialog.hide}
          onSaved={() => toast.push({ tone: "success", title: "Capabilities saved", description: "Publish and rebuild the website to apply its new configuration.", duration: 6000 })}
          open={featureDialog.open}
          site={featureDialog.subject.site}
          workspaceKey={workspace.key}
        />
      ) : null}
      {workspace?.capabilities.invite ? (
        <InviteMemberDialog
          accessOptions={workspace.capabilities.editorAccess ? workspace : undefined}
          invite={async (input) => {
            const sent = await agency.inviteMember(workspace.key, input);
            settled("Invitation couldn’t be sent");
            invitationToasts.sent(input.email, sent, { title: `Invitation sent to ${input.email}`, description: memberInvitationSentCopy(workspace.name, input.role) });
          }}
          key={`invite-${workspace.key}-${inviteDialog.key}-${workspace.capabilities.editorAccess}`}
          onClose={inviteDialog.hide}
          onFailure={(_email, error, retry) => actionFailed("Invitation couldn’t be sent", error, retry, KEPT_COPY)}
          open={inviteDialog.open}
          workspaceName={workspace.name}
        />
      ) : null}
      <RenameWorkspaceDialog
        current={renaming?.name ?? ""}
        key={`rename-${renameDialog.key}`}
        onClose={renameDialog.hide}
        onFailure={(retry) => renaming && failure(`${renaming.name} couldn’t be renamed`, retry, KEPT_COPY)}
        open={renameDialog.open}
        rename={async (next) => {
          if (!renaming) return;
          replace(await agency.updateWorkspace(renaming.key, { name: next }));
          settled(`${renaming.name} couldn’t be renamed`);
        }}
      />
      <ConfirmDialog
        confirmLabel="Delete workspace"
        description={deleting ? deleteWorkspaceCopy(deleting) : ""}
        onConfirm={() => deleting && void deleteWorkspace(deleting)}
        onOpenChange={(open) => !open && deleteDialog.hide()}
        open={deleteDialog.open}
        title={`Delete ${deleting?.name ?? "workspace"}?`}
      />
      <ConfirmDialog
        confirmLabel="Remove site"
        description={removing && workspace ? `${removing.name} leaves ${workspace.name} and the CMS. Its website stops receiving content, forms and orders from the CMS; its database and media stay with your hosting.` : ""}
        onConfirm={() => removing && workspace && void removeSite(workspace, removing)}
        onOpenChange={(open) => !open && removeDialog.hide()}
        open={removeDialog.open}
        title={`Remove ${removing?.name ?? "site"}?`}
      />
    </div>
  );
}

type Project = NonNullable<ClientWorkspace["projects"]>[number];
type SiteSection = { project?: Project; sites: ClientSite[] };

function siteSections(workspace: ClientWorkspace, query: string): SiteSection[] {
  const sites = [...workspace.sites].sort((a, b) => byName.compare(a.name, b.name));
  const siteMatches = (site: ClientSite) => matches(query, site.name, site.slug, site.siteUrl);
  const projects = (workspace.projects ?? []).filter(({ legacy }) => !legacy).sort((a, b) => byName.compare(a.name, b.name));
  const byProject = new Map<string, ClientSite[]>(projects.map(({ key }) => [key, []]));
  const withoutProject: ClientSite[] = [];
  for (const site of sites) {
    const assigned = byProject.get(site.projectKey ?? site.slug);
    if (assigned) assigned.push(site);
    else if (siteMatches(site)) withoutProject.push(site);
  }

  const sections: SiteSection[] = projects.flatMap((project) => {
    const assigned = byProject.get(project.key) ?? [];
    const projectMatches = matches(query, project.name, project.key);
    const visible = projectMatches ? assigned : assigned.filter(siteMatches);
    return projectMatches || visible.length > 0 ? [{ project, sites: visible }] : [];
  });
  if (withoutProject.length > 0) sections.push({ sites: withoutProject });
  return sections;
}

function listClass(view: DirectoryView): string {
  return view === "grid" ? "m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2 lg:grid-cols-3" : "m-0 flex list-none flex-col gap-2 p-0";
}

function deleteWorkspaceCopy(workspace: DirectoryWorkspace): string {
  const sites = workspace.sites.length;
  const what = sites ? `${workspace.name} and its ${plural(sites, "site", "sites")} leave the CMS, and everyone in it loses access.` : `${workspace.name} leaves the CMS, and everyone in it loses access.`;
  return sites
    ? `${what} The websites stop receiving content, forms and orders from the CMS; their databases and media stay with your hosting.`
    : what;
}

