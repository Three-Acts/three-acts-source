import type { ReactNode, Ref } from "react";
import { cn } from "../../lib/class-names";
import { Avatar, eyebrowClass, Skeleton, StatusBadge } from "../atoms";

/**
 * People in a table: the agency team (detail: workspaces) and, inside a
 * client workspace, its members (detail: last active). Columns line up
 * across rows because every row uses the same fixed widths.
 */
const cell = "flex h-5 shrink-0 items-center overflow-hidden pl-3";
const columns = { role: "w-35", detail: "w-45", status: "w-30", actions: "w-7" };

export function MemberTable({ children, detailLabel, footer, label }: { children: ReactNode; detailLabel: string; footer?: ReactNode; label: string }) {
  return (
    <div className="overflow-x-auto rounded-cms-lg border border-cms-line-strong bg-cms-surface">
      {/* ARIA roles rather than <table>: flex rows would cost the native table its semantics in some browsers. */}
      <div aria-label={label} className="min-w-180" role="table">
        <div role="rowgroup">
          <div className={cn("flex h-8 items-center gap-4 border-b border-cms-line-strong pl-1 pr-4", eyebrowClass)} role="row">
            <span className="min-w-0 flex-1 px-3" role="columnheader">Member</span>
            <span className={cn("shrink-0 px-3", columns.role)} role="columnheader">Role</span>
            <span className={cn("shrink-0 px-3", columns.detail)} role="columnheader">{detailLabel}</span>
            <span className={cn("shrink-0 px-3", columns.status)} role="columnheader">Status</span>
            <span className={cn("relative shrink-0", columns.actions)} role="columnheader"><span className="sr-only">Actions</span></span>
          </div>
        </div>
        <div role="rowgroup">{children}</div>
      </div>
      {/* Outside the table: a note about the people in it, not a row. */}
      {footer ? <div className="flex min-h-10 items-center gap-2 border-t border-cms-line-strong px-4 py-2.5 text-ui text-cms-muted">{footer}</div> : null}
    </div>
  );
}

type MemberRowProps = {
  /** The person's name, or an invitation's email. */
  name: string;
  /** Initials come from this; an invitation passes the email's first letters. */
  avatar?: string;
  /** "You", "Agency". */
  tag?: string;
  /** Their email, or who sent an invitation and when. */
  secondary: string;
  role: string;
  detail: string;
  status: { tone: "success" | "pending" | "attention"; label: string };
  /** The ··· menu. People the viewer can't change have none. */
  actions?: ReactNode;
  /** Raised while a menu about this row is open. */
  highlighted?: boolean;
  /** The row's role cell, for the role picker to open under. */
  roleRef?: Ref<HTMLDivElement>;
  rowRef?: Ref<HTMLDivElement>;
};

const rowClass = "flex h-14 items-center gap-4 border-b border-cms-line py-2.5 pl-1 pr-4 last:border-b-0";

export function MemberRow({ actions, avatar, detail, highlighted, name, role, roleRef, rowRef, secondary, status, tag }: MemberRowProps) {
  return (
    <div className={cn(rowClass, "transition-colors has-data-[popup-open]:bg-cms-raised", highlighted && "bg-cms-raised")} ref={rowRef} role="row">
      <div className="flex min-w-0 flex-1 items-center gap-2.5 pl-3" role="cell">
        <Avatar initials={avatar} name={name} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-ui font-medium text-cms-text">{name}</span>
            {tag ? <span className="shrink-0 text-ui text-cms-muted">{tag}</span> : null}
          </span>
          <span className="truncate text-ui text-cms-subtle">{secondary}</span>
        </div>
      </div>
      <div className={cn(cell, columns.role, "text-ui text-cms-text")} ref={roleRef} role="cell">{role}</div>
      <div className={cn(cell, columns.detail, "text-ui text-cms-muted")} role="cell">{detail}</div>
      <div className={cn(cell, columns.status)} role="cell"><StatusBadge label={status.label} tone={status.tone} /></div>
      <div className={cn("flex h-5 shrink-0 items-center justify-end", columns.actions)} role="cell">{actions}</div>
    </div>
  );
}

/** A row's shape while people load. */
export function MemberRowSkeleton() {
  return (
    <div aria-hidden="true" className={rowClass}>
      <div className="flex min-w-0 flex-1 items-center gap-2.5 pl-3">
        <Skeleton className="size-7 rounded-full" />
        <span className="flex flex-col gap-1.5">
          <Skeleton className="h-2.5 w-35" />
          <Skeleton className="h-2 w-45" />
        </span>
      </div>
      <div className={cn(cell, columns.role)}><Skeleton className="h-2.5 w-15" /></div>
      <div className={cn(cell, columns.detail)}><Skeleton className="h-2.5 w-22.5" /></div>
      <div className={cn(cell, columns.status)}><Skeleton className="h-2.5 w-14" /></div>
      <div className={cn("shrink-0", columns.actions)} />
    </div>
  );
}
