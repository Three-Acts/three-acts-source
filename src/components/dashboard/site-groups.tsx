import { useId, useState, type DragEvent } from "react";
import { ArchiveIcon, ArrowClockwiseIcon, ArrowRightIcon, ArrowsClockwiseIcon, CopyIcon, FolderIcon, FolderOpenIcon, GlobeIcon, ImageIcon, PencilLineIcon, PlusIcon, SlidersHorizontalIcon, TrashIcon } from "@phosphor-icons/react";
import type { AgencyClient } from "../../cms/agency-client";
import type { ClientSite, ClientWorkspace } from "../../cms/resolve-backend";
import { sitePath } from "../../cms/workspace-paths";
import { cn } from "../../lib/class-names";
import { websiteHost } from "../../lib/format";
import { siteThumbnail } from "../../lib/site-thumbnail";
import { Button, FormField, Modal, Select } from "../atoms";
import { useActionToasts } from "./action-toasts";
import { CardMenu } from "./card-menu";
import { DirectoryCard } from "./directory-card";
import { DialogFooter, DialogForm } from "./dialog-form";
import type { DirectoryView } from "./page-header";
import { ProjectSharing } from "./project-sharing";
import { hostingProblem, needsRetry, RETRY_BEFORE_OPENING } from "./site-text";
import { useDialog } from "./use-dialog";

type Project = NonNullable<ClientWorkspace["projects"]>[number];
type Section = { project?: Project; sites: ClientSite[] };
type MoveFrom = { site: ClientSite; project?: never } | { project: Project; site?: never };
type Props = {
  workspace: ClientWorkspace;
  sections: Section[];
  view: DirectoryView;
  listClass: string;
  canManage: boolean;
  refresh: number;
  retrying?: string;
  loadSharing?: AgencyClient["projectSharing"];
  onAdd?: (projectKey: string) => void;
  onResume?: (site: ClientSite) => void;
  onRename: (project: Project) => void;
  onDelete: (project: Project) => void;
  onMove: (site: ClientSite, projectKey: string | null) => Promise<void>;
  onFeatures: (site: ClientSite) => void;
  /** Each site’s ⋯ button, so focus can move on when a site leaves. */
  triggerRef: (slug: string) => (button: HTMLButtonElement | null) => void;
  /** Left out with the two below when the API can’t do it. */
  onArchive?: (site: ClientSite) => void;
  /** Agency admins only. */
  onDuplicate?: (site: ClientSite) => void;
  onRenameSite?: (site: ClientSite) => void;
  onCopy: (url: string) => void;
};

const dragType = "application/x-three-acts-site";
const noProject = "No project";

// Standalone sites inherit their own slug as their project identity. A
// registered project with that same key still owns it, even after a move.
function destinations(site: ClientSite, projects: Project[]) {
  const current = projects.find(project => project.key === (site.projectKey ?? site.slug));
  const options = projects.filter(project => project !== current).map(project => ({ value: project.key, label: project.name }));
  if (current && !projects.some(project => project.key === site.slug)) options.push({ value: "", label: noProject });
  return options;
}

function MoveSiteDialog({ from, projects, sites, busy, open, onClose, onSubmit }: {
  from: MoveFrom;
  projects: Project[];
  sites: ClientSite[];
  busy: boolean;
  open: boolean;
  onClose: () => void;
  onSubmit: (site: ClientSite, key: string) => void;
}) {
  const id = useId();
  const choices = from.site ? destinations(from.site, projects) : sites
    .filter(site => (site.projectKey ?? site.slug) !== from.project.key)
    .map(site => ({ value: site.slug, label: site.name, description: projects.find(project => project.key === site.projectKey)?.name ?? noProject }));
  const [choice, setChoice] = useState(choices[0]?.value ?? "");
  const selected = from.site ?? sites.find(site => site.slug === choice);
  const canSubmit = !!selected && choices.some(option => option.value === choice);
  return (
    <Modal
      className="w-110"
      footer={<DialogFooter busy={busy} busyLabel="Moving…" canSubmit={canSubmit} formId={id} onCancel={onClose} submitLabel="Move site" />}
      onClose={onClose}
      open={open}
      title={from.site ? `Move ${from.site.name}` : `Move a site to ${from.project.name}`}
    >
      <DialogForm busy={busy} busyLabel="Moving…" formId={id} onSubmit={event => {
        event.preventDefault();
        if (selected && canSubmit && !busy) onSubmit(selected, from.project?.key ?? choice);
      }}>
        <FormField className="mb-0" label={from.site ? "Move to" : "Site"}>
          <Select autoFocus disabled={busy} onValueChange={setChoice} options={choices} value={choice} />
        </FormField>
      </DialogForm>
    </Modal>
  );
}

function siteDetail(site: ClientSite, retrying: boolean, stagingUrl?: string) {
  if (stagingUrl) return "Staging · " + websiteHost(stagingUrl);
  if (retrying || site.hosting?.state === "working") return "Setting up…";
  if (site.hosting?.state === "reconcile") return "Hosting needs review";
  if (site.hosting?.state === "failed") return "Setup paused · " + site.hosting.step;
  return site.siteUrl ? websiteHost(site.siteUrl) : "CMS only";
}

export function SiteGroups({ workspace, sections, view, listClass, canManage, refresh, retrying, loadSharing, onAdd, onResume, onRename, onDelete, onMove, onFeatures, onArchive, onDuplicate, onRenameSite, onCopy, triggerRef }: Props) {
  const projects = (workspace.projects ?? []).filter(project => !project.legacy).sort((a, b) => a.name.localeCompare(b.name));
  const legacyProjects = new Map(workspace.projects?.filter(project => project.legacy).map(project => [project.key, project]));
  const [stagingPreview, setStagingPreview] = useState<string>();
  const [siteRefresh, setSiteRefresh] = useState<Record<string, number>>({});
  const [openMenu, setOpenMenu] = useState<string>();
  const dialog = useDialog<MoveFrom>(canManage);
  const { toast, settled, failed } = useActionToasts(JSON.stringify([workspace.key, canManage]));
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState<ClientSite>();
  const [over, setOver] = useState<string>();
  const canHost = canManage && workspace.setup?.allowed !== false;
  const canMove = canManage && !busy && projects.length > 0;
  const targets = dragging && canMove ? destinations(dragging, projects) : [];
  const groups = [...sections];
  if (targets.some(target => !target.value) && !groups.some(group => !group.project)) groups.push({ sites: [] });

  function endDrag() {
    setDragging(undefined);
    setOver(undefined);
  }

  async function move(site: ClientSite, key: string) {
    if (!canMove || !destinations(site, projects).some(option => option.value === key)) return;
    const failure = `${site.name} couldn’t be moved`;
    setBusy(true);
    try {
      await onMove(site, key || null);
      dialog.hide();
      settled(failure);
      const project = projects.find(item => item.key === key);
      toast.push({ tone: "success", title: project ? `${site.name} moved to ${project.name}` : `${site.name} moved out of its project`, duration: 4000 });
    } catch (error) {
      failed(failure, error, () => void move(site, key));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {groups.map(({ project, sites }) => {
        const key = project?.key ?? "";
        const allowed = targets.some(target => target.value === key);
        const active = allowed && over === key;
        const canAddExisting = project && workspace.sites.some(site => (site.projectKey ?? site.slug) !== key);
        const filtered = project && !sites.length && workspace.sites.some(site => (site.projectKey ?? site.slug) === key);
        return (
          <section
            aria-label={project?.name ?? "Sites outside projects"}
            className={cn(
              "relative flex flex-col gap-3 rounded-cms-lg",
              allowed && "outline-1 outline-offset-4 outline-dashed outline-cms-track",
              active && "bg-cms-accent/10 outline-2 outline-solid outline-cms-accent"
            )}
            key={key}
            onDragOver={event => {
              if (!allowed || !event.dataTransfer.types.includes(dragType)) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              setOver(key);
            }}
            onDragLeave={event => {
              if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                setOver(current => current === key ? undefined : current);
              }
            }}
            onDrop={event => {
              if (!dragging || !allowed || event.dataTransfer.getData(dragType) !== dragging.slug) return;
              event.preventDefault();
              endDrag();
              void move(dragging, key);
            }}
          >
            {project && (
              <div className="flex min-h-7 items-center gap-2">
                <FolderIcon aria-hidden="true" className="text-cms-muted" size={16} />
                <h2 className="m-0 truncate text-ui-lg font-semibold">{project.name}</h2>
                {canManage && project.sharing && loadSharing && (
                  <ProjectSharing load={loadSharing} project={project} workspace={workspace} />
                )}
                {canManage && (
                  <CardMenu label={`${project.name} project actions`} items={[
                    ...(onAdd ? [{ label: "New site", icon: <PlusIcon size={13} />, onSelect: () => onAdd(key) }] : []),
                    ...(canAddExisting ? [{ label: "Move existing site…", icon: <FolderOpenIcon size={13} />, disabled: busy, onSelect: () => dialog.show({ project }) }] : []),
                    { label: "Rename project…", icon: <PencilLineIcon size={13} />, onSelect: () => onRename(project) },
                    { label: "Delete project…", icon: <TrashIcon size={13} />, danger: true, disabled: busy, onSelect: () => onDelete(project) }
                  ]} />
                )}
                {active && <span className="ml-auto text-ui text-cms-text">Move {dragging?.name} here</span>}
              </div>
            )}
            {!project && projects.length > 0 && <h2 className="m-0 text-ui-lg font-semibold">Standalone sites</h2>}
            {!project && active && sites.length > 0 && (
              <span className="pointer-events-none absolute top-0 left-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-cms bg-cms-accent px-2 py-1 text-ui text-cms-accent-ink">
                Move {dragging?.name} out of its project
              </span>
            )}
            {!sites.length ? (
              <div className="flex flex-wrap items-center justify-center gap-3 rounded-cms-lg border border-dashed border-cms-line-strong px-3 py-4 text-center text-ui text-cms-subtle">
                <p className="m-0">
                  {!project ? "Drop a site here to move it out of its project." : filtered ? "No matching sites in this project." : canManage && canAddExisting ? "Drag a site here" : "No sites in this project yet."}
                </p>
                {project && onAdd && <Button aria-label={`Add site to ${project.name}`} onClick={() => onAdd(key)}>Add site</Button>}
              </div>
            ) : (
              <ul aria-label={`Sites in ${project?.name ?? workspace.name}`} className={listClass}>
                {sites.map(entry => {
                  // A failed permission refresh can retain the last directory with management disabled.
                  const site = canHost || !entry.hosting ? entry : { ...entry, hosting: undefined };
                  const href = sitePath(workspace.slug, site.slug);
                  const thumbnail = siteThumbnail(site, stagingPreview === href, Math.max(refresh, siteRefresh[href] ?? 0));
                  const legacyProject = legacyProjects.get(site.projectKey ?? site.slug);
                  const movable = canMove && destinations(site, projects).length > 0;
                  const drag = movable ? {
                    onDragStart(event: DragEvent<HTMLLIElement>) {
                      if ((event.target as Element).closest(":is(button, a):not([data-card-link])")) {
                        event.preventDefault();
                        return;
                      }
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData(dragType, site.slug);
                      setDragging(site);
                    },
                    onDragEnd: endDrag
                  } : undefined;
                  // Until setup finishes there's no working site to open, visit or set up.
                  const blocked = Boolean(onResume) && needsRetry(site);
                  const problem = blocked && retrying !== site.slug ? site.hosting : undefined;
                  return (
                    <DirectoryCard
                      blocked={blocked ? { menuOpen: openMenu === href, onOpenMenu: () => setOpenMenu(href), reason: problem && hostingProblem(problem) } : undefined}
                      detail={siteDetail(site, retrying === site.slug, thumbnail.staging ? thumbnail.siteUrl : undefined)}
                      drag={drag}
                      href={href}
                      key={site.slug}
                      kind="site"
                      menu={<CardMenu
                        items={[
                          ...(blocked ? [] : [{ label: "Open CMS", icon: <ArrowRightIcon size={13} />, onSelect: () => window.location.assign(href) }]),
                          ...(onResume && blocked ? [{ label: "Retry setup", icon: <ArrowClockwiseIcon size={13} />, disabled: Boolean(retrying), onSelect: () => onResume(site) }] : []),
                          ...(site.hosting?.repository ? [{ label: "Open GitHub repository", icon: <GlobeIcon size={13} />, onSelect: () => window.open(site.hosting?.repository, "_blank", "noopener") }] : []),
                          ...(site.hosting?.stagingUrl && site.hosting.state === "ready" ? [{ label: "Visit staging", icon: <GlobeIcon size={13} />, onSelect: () => window.open(site.hosting?.stagingUrl, "_blank", "noopener") }] : []),
                          ...(thumbnail.canSwitch ? [{ label: thumbnail.staging ? "Show main thumbnail" : "Show staging thumbnail", icon: <ImageIcon size={13} />, onSelect: () => setStagingPreview(thumbnail.staging ? undefined : href) }] : []),
                          ...(thumbnail.generated ? [{ label: "Refresh thumbnail", icon: <ArrowsClockwiseIcon size={13} />, onSelect: () => { const now = Date.now(); setSiteRefresh(current => ({ ...current, [href]: now })); } }] : []),
                          ...(blocked ? [] : [
                            { label: "Visit website", icon: <GlobeIcon size={13} />, disabled: !site.siteUrl, onSelect: () => site.siteUrl && window.open(site.siteUrl, "_blank", "noopener") },
                            { label: "Copy website address", icon: <CopyIcon size={13} />, disabled: !site.siteUrl, onSelect: () => site.siteUrl && onCopy(site.siteUrl) }
                          ]),
                          ...(movable ? [{ label: "Move site…", icon: <FolderOpenIcon size={13} />, onSelect: () => dialog.show({ site }) }] : []),
                          ...(blocked ? [] : [{ label: "Site settings", icon: <SlidersHorizontalIcon size={13} />, onSelect: () => window.location.assign(`${href}#site-settings`) }]),
                          ...(canManage && legacyProject ? [{ label: "Rename project…", icon: <PencilLineIcon size={13} />, onSelect: () => onRename(legacyProject) }] : []),
                          ...(canManage ? [
                            { label: "Manage capabilities…", icon: <SlidersHorizontalIcon size={13} />, onSelect: () => onFeatures(site) },
                            ...(onRenameSite ? [{ label: "Rename site…", icon: <PencilLineIcon size={13} />, onSelect: () => onRenameSite(site) }] : []),
                            ...(onDuplicate ? [{ label: "Duplicate site…", icon: <CopyIcon size={13} />, onSelect: () => onDuplicate(site) }] : []),
                            ...(onArchive ? [{ label: "Archive site…", icon: <ArchiveIcon size={13} />, danger: true, onSelect: () => onArchive(site) }] : [])
                          ] : [])
                        ]}
                        label={`${site.name} actions`}
                        note={problem && hostingProblem(problem, RETRY_BEFORE_OPENING)}
                        onOpenChange={open => setOpenMenu(open ? href : undefined)}
                        open={openMenu === href}
                        triggerRef={triggerRef(site.slug)}
                      />}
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
        );
      })}
      {dialog.subject && canManage && (
        <MoveSiteDialog busy={busy} from={dialog.subject} key={dialog.key} onClose={dialog.hide} onSubmit={move}
          open={dialog.open} projects={projects} sites={workspace.sites} />
      )}
    </>
  );
}
