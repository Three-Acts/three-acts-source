import type { MouseEventHandler, ReactNode, Ref } from "react";
import { ArrowLeftIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import { Avatar, controlShadow, focusRing, iconButtonVariants, Input, Skeleton, wellShadow } from "../atoms";
import { DashboardIcon } from "./dashboard-icon";

export type DirectoryView = "grid" | "list";

/** A link inside the dashboard. */
type PageLink = { href: string; onOpen: MouseEventHandler<HTMLAnchorElement> };

type PageHeaderProps = {
  /** Buttons, rightmost: create and invite on a directory, Invite on Team, Save on Settings. */
  actions?: ReactNode;
  /** A page inside another one: the way back, left of the title. */
  back?: PageLink & { label: string };
  /** Under the title: a tab's summary, or a workspace's counts (`WorkspaceCounts`). */
  description?: ReactNode;
  /**
   * Figma Kind. Directory: search, the grid/list switch and create actions, 4px apart.
   * Tab: a status, search and actions, 8px apart.
   */
  kind: "directory" | "tab";
  /** While the page loads, search and the view switch are disabled. */
  loading?: boolean;
  /** Inside a client workspace: its mark left of the title. A skeleton until the name is known. */
  mark?: { name?: string; src?: string };
  /** Search, and on a directory the grid/list switch; off when there's nothing to search. */
  search?: { label: string; placeholder: string; query: string; onQuery: (query: string) => void; disabled?: boolean; view?: DirectoryView; onView?: (view: DirectoryView) => void };
  /** A tab's quiet text left of the toolbar, e.g. "Unsaved changes", announced as it changes. */
  status?: string;
  /** The heading. A skeleton while a workspace's name is unknown. */
  title?: string;
  titleRef?: Ref<HTMLHeadingElement>;
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** How many sites are archived. */
export function ArchivedCount({ count }: { count: number }) {
  return <span className="flex items-center gap-1 text-cms-subtle"><DashboardIcon name="archive" />{count} archived</span>;
}

/** A client workspace's site and member counts, for a directory header's description. Archived sites link to their page. */
export function WorkspaceCounts({ archived, members, sites }: { archived?: PageLink & { count: number }; members?: number; sites: number }) {
  return (
    <span className="flex items-center gap-3 text-cms-subtle">
      <span className="flex items-center gap-1"><DashboardIcon name="globe" />{plural(sites, "site", "sites")}</span>
      {members !== undefined ? <span className="flex items-center gap-1"><DashboardIcon name="users-three" />{plural(members, "member", "members")}</span> : null}
      {archived?.count ? (
        <a className={cn("rounded-cms-sm transition-colors hover:*:text-cms-text", focusRing)} href={archived.href} onClick={archived.onOpen}><ArchivedCount count={archived.count} /></a>
      ) : null}
    </span>
  );
}

/**
 * The heading row of a dashboard page (Figma PageHeader): the workspace or site
 * directory, and each tab (Team, Members, Settings). Page-level, so no edge and
 * no bar padding.
 */
export function PageHeader({ actions, back, description, kind, loading, mark, search, status, title, titleRef }: PageHeaderProps) {
  const searchDisabled = loading || search?.disabled;
  return (
    <div className={cn("flex min-h-10 flex-wrap items-center justify-between gap-y-3", kind === "directory" ? "gap-x-6" : "gap-x-4")}>
      <div className="flex min-w-0 items-center gap-3">
        {back ? (
          <a aria-label={back.label} className={iconButtonVariants({ tone: "raised", size: "sm" })} href={back.href} onClick={back.onOpen}>
            <ArrowLeftIcon aria-hidden="true" size={14} />
          </a>
        ) : null}
        {mark ? mark.name ? <Avatar name={mark.name} shape="workspace" size="lg" src={mark.src} /> : <Skeleton className="size-10 shrink-0 rounded-cms" /> : null}
        <div className="flex min-w-0 flex-col gap-0.5">
          {title ? <h1 className="m-0 truncate text-title font-semibold text-cms-text" ref={titleRef} tabIndex={-1}>{title}</h1> : <Skeleton className="my-1 h-3.5 w-40" />}
          {title && description ? <p className="m-0 truncate text-ui text-cms-muted">{description}</p> : null}
        </div>
      </div>
      <div className={cn("flex items-center", kind === "directory" ? "min-w-0 max-w-full flex-wrap gap-1 gap-y-2" : "gap-2")}>
        {/* Always mounted on a tab so the change is announced; empty, it leaves the flex flow and adds no gap. */}
        {kind === "tab" ? <p aria-live="polite" className="m-0 whitespace-nowrap text-ui text-cms-subtle empty:absolute">{status}</p> : null}
        {search ? (
          <>
            <Input
              aria-label={search.label}
              disabled={searchDisabled}
              frameClassName={kind === "directory" ? "w-60 max-w-[calc(100%-4rem)]" : "w-60"}
              onChange={(event) => search.onQuery(event.target.value)}
              placeholder={search.placeholder}
              type="search"
              value={search.query}
            />
            {search.view && search.onView ? <ViewSwitch disabled={searchDisabled} onView={search.onView} view={search.view} /> : null}
          </>
        ) : null}
        {actions}
      </div>
    </div>
  );
}

const views: { value: DirectoryView; label: string; icon: "grid-four" | "list-bullets" }[] = [
  { value: "grid", label: "Grid", icon: "grid-four" },
  { value: "list", label: "List", icon: "list-bullets" }
];

/** Grid or list: a two-item segmented control of icon buttons. */
function ViewSwitch({ disabled, onView, view }: { disabled?: boolean; onView: (view: DirectoryView) => void; view: DirectoryView }) {
  return (
    <div aria-label="View" className={cn("flex h-control-sm items-center gap-0.5 rounded-cms border border-cms-line-strong bg-cms-surface p-px", wellShadow)} role="group">
      {views.map((option) => {
        const active = option.value === view;
        return (
          <button
            aria-label={option.label}
            aria-pressed={active}
            className={cn(
              "grid size-6 place-items-center rounded-cms-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50",
              active ? cn("bg-cms-raised text-cms-text", controlShadow) : "text-cms-muted hover:text-cms-text",
              focusRing
            )}
            disabled={disabled}
            key={option.value}
            onClick={() => onView(option.value)}
            type="button"
          >
            <DashboardIcon name={option.icon} />
          </button>
        );
      })}
    </div>
  );
}
