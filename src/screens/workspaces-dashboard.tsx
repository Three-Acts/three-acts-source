import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRightIcon, PencilLineIcon, PlusIcon, SlidersHorizontalIcon, TrashIcon, UserIcon, UsersIcon } from "@phosphor-icons/react";
import type { SiteFeature } from "@three-acts/sdk";
import type { AuthUser } from "@three-acts/sdk/auth";
import type { MeView, WorkspaceCapabilities } from "@three-acts/authoring/agency";
import type { AgencyClient } from "../cms/agency-client";
import { copyText } from "../lib/copy-text";
import { matchesQuery } from "../lib/matches-query";
import { siteThumbnail } from "../lib/site-thumbnail";
import { SiteGroups } from "../components/dashboard/site-groups";
import type { ClientSite, ClientWorkspace } from "../cms/resolve-backend";
import { SETTINGS_PATH, TEAM_PATH, WORKSPACES_PATH, workspacePath, workspaceTabPath, type WorkspaceTab } from "../cms/workspace-paths";
import { Button, ConfirmDialog, SplitButton } from "../components/atoms";
import { SiteFeaturesDialog } from "../components/dashboard/site-features-dialog";
import { useMemberFocus } from "../components/dashboard/use-member-focus";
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
  RenameSiteDialog,
  RenameWorkspaceDialog,
  SettingsSkeleton,
  archiveSiteCopy,
  deleteWorkspaceCopy,
  hostingProblem,
  hostingProblemTitle,
  linkClick,
  needsRetry,
  siteConfigurationTitle,
  siteManagement,
  useActionToasts,
  useDialog,
  useInvitationToasts,
  memberInvitationSentCopy,
  type DirectoryView,
  type LeaveGuard,
  type Navigate
} from "../components/dashboard";
import { ArchivedSitesPage } from "./archived-sites-page";
import { TeamTab } from "./team-tab";
import { WorkspaceMembersTab } from "./workspace-members-tab";
import { WorkspaceSettingsTab } from "./workspace-settings-tab";

// Settings uses the editor's field controls, so it loads with them rather than with the first screen.
const AgencySettingsTab = lazy(() => import("./agency-settings-tab"));
const SiteConfigurationTab = lazy(() => import("./site-configuration-tab"));

/** A workspace as the dashboard shows it. Without the agency store only `open` is ever allowed. */
export type DirectoryWorkspace = ClientWorkspace & { logoUrl?: string; memberCount?: number; capabilities: WorkspaceCapabilities & { editorAccess?: true; manageCollections?: boolean } };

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
  /** Which of the workspace's pages is open: its sites, its archived sites, its members or its settings. */
  workspaceTab: WorkspaceTab;
  /** The site whose shop and email settings are open. */
  configuring?: string;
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

/** The workspaces dashboard and, inside a client workspace, its sites. */
export function WorkspacesDashboard({ agency, configuring, directory, navigate, notice, onLeaveGuard, onNoticeShown, onRetry, onSignOut, refreshFailed, tab, updateWorkspaces, user, workspaceSlug, workspaceTab }: DashboardProps) {
  const me = directory.me;
  const workspaces = useMemo(
    () => directory.status === "ready" ? [...directory.workspaces].sort((a, b) => byName.compare(a.name, b.name)) : [],
    [directory]
  );
  const workspace = workspaceSlug ? workspaces.find(({ slug }) => slug === workspaceSlug) : undefined;
  const canCreateWorkspace = Boolean(me?.capabilities.manageWorkspaces);
  const canAddSiteHere = Boolean(workspace?.capabilities.manageSites);
  const retryScope = JSON.stringify([canCreateWorkspace, workspace?.key, workspace?.setup?.allowed, workspaces.map(({ key, capabilities }) => [key, capabilities])]);
  const { toast, settled, failure, failed: actionFailed } = useActionToasts(retryScope);
  const invitationToasts = useInvitationToasts(agency, Boolean(workspace?.capabilities.invite));
  const [unread, setUnread] = useState(me?.unreadNotifications ?? 0);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<DirectoryView>(storedView);
  const [refresh, setRefresh] = useState(0);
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
  const renameProject = useDialog<Project>(canAddSiteHere);
  const deleteProjectDialog = useDialog<{ workspaceKey: string; project: Project }>(canAddSiteHere);
  const inviteDialog = useDialog(Boolean(workspace?.capabilities.invite));
  const renameDialog = useDialog<DirectoryWorkspace>();
  const deleteDialog = useDialog<DirectoryWorkspace>();
  const can = siteManagement(workspace);
  const archiveDialog = useDialog<ClientSite>(can.manage);
  const renameSiteDialog = useDialog<ClientSite>(can.manage);
  const duplicateDialog = useDialog<ClientSite>(can.duplicate);
  const featureDialog = useDialog<{ workspaceKey: string; site: ClientSite }>(canAddSiteHere);
  const renaming = workspaces.find(({ key }) => key === renameDialog.subject?.key);
  const deleting = workspaces.find(({ key }) => key === deleteDialog.subject?.key);
  if (renameDialog.open && !renaming?.capabilities.editSettings) renameDialog.hide();
  if (deleteDialog.open && !deleting?.capabilities.delete) deleteDialog.hide();
  const archiving = archiveDialog.subject;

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
  const sections = workspace ? siteSections(workspace, query) : [];
  const siteFocus = useMemberFocus(sections.flatMap(({ sites }) => sites.map(({ slug }) => slug)), false);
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

  const deletingProject = deleteProjectDialog.subject?.workspaceKey === workspace?.key ? deleteProjectDialog.subject?.project : undefined;
  const loading = directory.status === "loading";
  const failed = directory.status === "error";

  const replace = (next: DirectoryWorkspace) => updateWorkspaces((current) => current.map((item) => item.key === next.key ? { ...item, ...next } : item));

  const [retrying, setRetrying] = useState<string>();
  function showSetup(next: DirectoryWorkspace, slug: string) {
    replace(next);
    const site = next.sites.find(s => s.slug === slug);
    if (!site?.hosting) return false;
    if (site.hosting.state === "ready") {
      toast.push({ tone: "success", title: `${site.name} is set up`, description: "Its website is being built.", duration: 6000 });
    } else if (needsRetry(site)) {
      toast.push({ tone: "warning", title: hostingProblemTitle(site), description: hostingProblem(site.hosting), duration: 9000 });
    } else {
      toast.push({ tone: "info", title: `${site.name} is saved`, description: "Hosting is still being set up. Refresh to check again.", duration: 9000 });
    }
    return true;
  }

  async function resume(target: DirectoryWorkspace, site: ClientSite) {
    if (!agency.retrySetup || retrying) return;
    setRetrying(site.slug);
    try {
      showSetup(await agency.retrySetup(target.key, site.slug), site.slug);
      settled("Setup couldn’t resume");
    } catch (error) {
      actionFailed("Setup couldn’t resume", error, () => void resume(target, site), "Refresh this workspace to check the latest status.");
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

  async function deleteProject(target: DirectoryWorkspace, project: Project) {
    const message = `${project.name} couldn’t be deleted`;
    try {
      replace(await agency.deleteProject(target.key, project.key));
      settled(message);
      toast.push({ tone: "success", title: `${project.name} deleted`, duration: 5000 });
    } catch (error) {
      actionFailed(message, error, () => deleteProjectDialog.show({ workspaceKey: target.key, project }));
    }
  }

  async function archiveSite(target: DirectoryWorkspace, site: ClientSite) {
    const message = `${site.name} couldn’t be archived`;
    try {
      replace(await agency.archiveSite(target.key, site.slug));
      settled(message);
      toast.push({ tone: "success", title: `${site.name} archived`, duration: 5000 });
    } catch (error) {
      actionFailed(message, error, () => void archiveSite(target, site));
    }
  }

  async function restoreSite(target: DirectoryWorkspace, site: { slug: string; name: string }) {
    const message = `${site.name} couldn’t be restored`;
    try {
      replace(await agency.restoreSite(target.key, site.slug));
      settled(message);
      toast.push({ tone: "success", title: `${site.name} restored`, duration: 5000 });
    } catch (error) {
      actionFailed(message, error, () => void restoreSite(target, site));
    }
  }

  /** The API makes a site without capabilities, so a new one gets its choice right after. The site stays if that fails. */
  async function chooseFeatures(workspaceKey: string, site: { slug: string; name: string }, features: readonly SiteFeature[] | null) {
    const message = `Capabilities for ${site.name} couldn’t be saved`;
    try {
      await agency.updateSiteFeatures(workspaceKey, site.slug, features);
      settled(message);
    } catch (error) {
      actionFailed(message, error, () => void chooseFeatures(workspaceKey, site, features));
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
      activeTab={tab ?? (!workspaceSlug ? "dashboard" : workspaceTab === "archived" ? "overview" : workspaceTab)}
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
  } else if (configuring) {
    const site = workspace?.sites.find(({ slug }) => slug === configuring);
    const title = siteConfigurationTitle(Boolean(workspace?.capabilities.delete));
    const loadingPage = <><PageHeader kind="tab" mark={{ name: workspace?.name, src: workspace?.logoUrl }} title={workspace && title} /><SettingsSkeleton sections={[{ title: "Shop pricing", fields: ["w-140", "w-140", "w-140"] }]} /></>;
    content = failed ? (
      <>
        <PageHeader kind="tab" title="Site settings" />
        <EmptyState action={<Button onClick={onRetry}>Try again</Button>} description="Check your connection and try again. Nothing you’ve saved is affected." icon="warning-circle" title="These settings couldn’t load" />
      </>
    ) : !workspace || !site ? loadingPage : !canAddSiteHere ? (
      <>
        <PageHeader description={`${site.name} · ${workspace.name}`} kind="tab" mark={{ name: workspace.name, src: workspace.logoUrl }} title={title} />
        <EmptyState action={<Button onClick={() => navigate(workspacePath(workspace.slug))}>Back to sites</Button>} description="Only workspace admins can see and change these settings. Ask one of them if something needs updating." icon="lock" title="You can’t open these settings" />
      </>
    ) : !can.manage ? (
      <>
        <PageHeader description={`${site.name} · ${workspace.name}`} kind="tab" mark={{ name: workspace.name, src: workspace.logoUrl }} title={title} />
        <EmptyState action={<Button onClick={() => navigate(workspacePath(workspace.slug))}>Back to sites</Button>} description="Source needs an update before you can change these settings here. Ask your developer to update it." icon="lock" title="These settings aren’t available yet" />
      </>
    ) : (
      <Suspense fallback={loadingPage}>
        <SiteConfigurationTab agency={agency} key={`${workspace.key}/${site.slug}`} navigate={navigate} onLeaveGuard={onLeaveGuard} site={site} workspace={workspace} />
      </Suspense>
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
  } else if (workspaceSlug && workspaceTab === "archived") {
    content = (
      <ArchivedSitesPage
        failed={failed}
        key={workspace?.key ?? "loading"}
        navigate={navigate}
        onRestore={(site) => workspace && void restoreSite(workspace, site)}
        onRetry={onRetry}
        workspace={workspace}
        workspaceSlug={workspaceSlug}
      />
    );
  } else if (workspaceSlug) {
    const archivedPath = workspaceTabPath(workspaceSlug, "archived");
    const canManageProjects = canAddSiteHere && workspace?.projects !== undefined;
    const hasSitesOrProjects = Boolean(workspace?.sites.length || workspace?.projects?.length);
    const searchLabel = workspace?.projects === undefined ? "Find a site" : "Find a site or project";
    content = (
      <>
        <PageHeader
          actions={canAddSite || canManageProjects || loading || workspace?.capabilities.invite ? (
            <>
              {workspace?.capabilities.invite ? <Button className="px-2" onClick={() => inviteDialog.show()}><UserIcon aria-hidden="true" size={13} />Invite</Button> : null}
              {canManageProjects && canAddSite ? (
                <SplitButton label="New site" onClick={() => newSite.show()} options={[
                  { label: "New project", onSelect: () => newProject.show() }
                ]} />
              ) : canManageProjects ? (
                <Button className="px-2" onClick={() => newProject.show()}><PlusIcon aria-hidden="true" size={13} />New project</Button>
              ) : canAddSite || loading ? (
                <Button disabled={loading} onClick={() => newSite.show()} className="px-2" variant="primary"><PlusIcon aria-hidden="true" size={13} />New site</Button>
              ) : null}
            </>
          ) : null}
          description={workspace ? (
            <WorkspaceCounts
              archived={{ count: workspace.archivedSites?.length ?? 0, href: archivedPath, onOpen: linkClick(archivedPath, navigate) }}
              members={workspace.memberCount}
              sites={workspace.sites.length}
            />
          ) : undefined}
          kind="directory"
          loading={loading}
          mark={{ name: workspace?.name, src: workspace?.logoUrl }}
          search={(loading || hasSitesOrProjects) ? { label: searchLabel, placeholder: searchLabel, query, onQuery: setQuery, view, onView: chooseView } : undefined}
          title={workspace?.name}
          titleRef={siteFocus.heading}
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
          <SiteGroups
            canManage={canAddSiteHere}
            refresh={refresh}
            retrying={retrying}
            loadSharing={agency.projectSharing}
            key={workspace.key}
            listClass={listClass(view)}
            onAdd={canAddSite ? newSite.show : undefined}
            onResume={canAddSite && agency.retrySetup ? site => void resume(workspace, site) : undefined}
            onCopy={copyAddress}
            onDelete={project => deleteProjectDialog.show({ workspaceKey: workspace.key, project })}
            onFeatures={site => featureDialog.show({ workspaceKey: workspace.key, site })}
            onMove={async (site, projectKey) => replace(await agency.moveSite(workspace.key, site.slug, projectKey))}
            onArchive={can.manage ? archiveDialog.show : undefined}
            onDuplicate={can.duplicate ? duplicateDialog.show : undefined}
            onRenameSite={can.manage ? renameSiteDialog.show : undefined}
            onRename={renameProject.show}
            sections={sections}
            triggerRef={siteFocus.trigger}
            view={view}
            workspace={workspace}
          />
        ) : null}
      </>
    );
  } else {
    const shown = workspaces.filter((item) => matchesQuery(query, item.name, item.slug, ...item.sites.flatMap((site) => [site.name, site.siteUrl])));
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
          <ConfirmDialog
            confirmLabel="Delete project"
            description={`Only the project will be deleted. Its sites will stay in ${workspace.name} with their content and settings intact.`}
            onConfirm={() => deletingProject && void deleteProject(workspace, deletingProject)}
            onOpenChange={open => !open && deleteProjectDialog.hide()}
            open={deleteProjectDialog.open && !!deletingProject}
            title={`Delete ${deletingProject?.name ?? "project"}?`}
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
          agencyAdmin={workspace.capabilities.delete}
          availability={agency.availability}
          create={async (input, features) => {
            const next = await agency.createSite(workspace.key, input);
            // A new site starts with none.
            if (features?.length !== 0) await chooseFeatures(workspace.key, input, features);
            if (showSetup(next, input.slug)) return;
            settled(`${input.name} couldn’t be created`);
            toast.push({ tone: "success", title: `${input.name} added`, description: "Open it to start adding content.", duration: 6000 });
          }}
          initialProjectKey={newSite.subject}
          key={`new-site-${workspace.key}-${newSite.key}`}
          onClose={newSite.hide}
          onFailure={(entered, error, retry) => actionFailed(`${entered} couldn’t be created`, error, retry, KEPT_COPY)}
          open={newSite.open}
          projects={workspace.projects}
          workspace={workspace}
        />
      ) : null}
      {workspace && duplicateDialog.subject ? (
        <NewSiteDialog
          agencyAdmin={workspace.capabilities.delete}
          availability={agency.availability}
          create={async (input) => {
            if (!duplicateDialog.subject) return;
            const { name, slug, confirm, visibility } = input;
            const next = await agency.duplicateSite(workspace.key, duplicateDialog.subject.slug, { name, slug, confirm, visibility });
            settled(`${name} couldn’t be created`);
            if (showSetup(next, slug)) return;
            toast.push({ tone: "success", title: `${name} added`, description: "The setup is copied. Open it to start adding content.", duration: 6000 });
          }}
          key={`duplicate-site-${workspace.key}-${duplicateDialog.key}`}
          onClose={duplicateDialog.hide}
          onFailure={(entered, error, retry) => actionFailed(`${entered} couldn’t be created`, error, retry, KEPT_COPY)}
          open={duplicateDialog.open}
          projects={workspace.projects}
          source={duplicateDialog.subject}
          workspace={workspace}
        />
      ) : null}
      {workspace ? (
        <RenameSiteDialog
          current={renameSiteDialog.subject?.name ?? ""}
          key={`rename-site-${workspace.key}-${renameSiteDialog.key}`}
          onClose={renameSiteDialog.hide}
          onFailure={(retry, error) => renameSiteDialog.subject && actionFailed(`${renameSiteDialog.subject.name} couldn’t be renamed`, error, retry, KEPT_COPY)}
          open={renameSiteDialog.open}
          rename={async (name) => {
            const site = renameSiteDialog.subject;
            if (!site) return;
            replace(await agency.updateSite(workspace.key, site.slug, { name }));
            settled(`${site.name} couldn’t be renamed`);
            toast.push({ tone: "success", title: `Site renamed to ${name}`, duration: 5000 });
          }}
        />
      ) : null}
      {workspace?.capabilities.manageSites && featureDialog.subject?.workspaceKey === workspace.key ? (
        <SiteFeaturesDialog
          agency={agency}
          agencyAdmin={workspace.capabilities.delete}
          key={`site-features-${workspace.key}-${featureDialog.key}`}
          onClose={featureDialog.hide}
          onFailure={(error, retry) => actionFailed("Capabilities couldn’t be saved", error, retry, KEPT_COPY)}
          onSaved={() => {
            settled("Capabilities couldn’t be saved");
            toast.push({ tone: "success", title: "Capabilities saved", description: "Publish the website again for changes to show.", duration: 6000 });
          }}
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
        confirmLabel="Archive site"
        description={archiving ? archiveSiteCopy(archiving.name) : ""}
        onConfirm={() => archiving && workspace && void archiveSite(workspace, archiving)}
        onOpenChange={(open) => !open && archiveDialog.hide()}
        open={archiveDialog.open}
        title={`Archive ${archiving?.name ?? "site"}?`}
      />
    </div>
  );
}

type Project = NonNullable<ClientWorkspace["projects"]>[number];
type SiteSection = { project?: Project; sites: ClientSite[] };

function siteSections(workspace: ClientWorkspace, query: string): SiteSection[] {
  const sites = [...workspace.sites].sort((a, b) => byName.compare(a.name, b.name));
  const siteMatches = (site: ClientSite) => matchesQuery(query, site.name, site.slug, site.siteUrl);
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
    const projectMatches = matchesQuery(query, project.name, project.key);
    const visible = projectMatches ? assigned : assigned.filter(siteMatches);
    return projectMatches || visible.length > 0 ? [{ project, sites: visible }] : [];
  });
  if (withoutProject.length > 0) sections.push({ sites: withoutProject });
  return sections;
}

function listClass(view: DirectoryView): string {
  return view === "grid" ? "m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2 lg:grid-cols-3" : "m-0 flex list-none flex-col gap-2 p-0";
}

