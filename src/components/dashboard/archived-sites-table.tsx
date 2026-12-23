import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react";
import type { ClientWorkspace } from "../../cms/resolve-backend";
import { cn } from "../../lib/class-names";
import { formatDateTime, websiteHost } from "../../lib/format";
import { Avatar, eyebrowClass, Skeleton } from "../atoms";
import { CardMenu } from "./card-menu";

export type ArchivedSite = NonNullable<ClientWorkspace["archivedSites"]>[number];

const rowClass = "flex items-center gap-4 border-b border-cms-line";
const columns = { archived: "w-25 shrink-0 sm:w-40", archivedBy: "w-50 shrink-0 max-sm:hidden", actions: "w-7 shrink-0" };

/** Sites out of use but kept. Restore is in each row's menu, so nobody brings one back by accident. `sites` is undefined while they load. */
export function ArchivedSitesTable({ onRestore, sites, triggerRef }: {
  onRestore: (site: ArchivedSite) => void;
  sites?: ArchivedSite[];
  triggerRef: (slug: string) => (button: HTMLButtonElement | null) => void;
}) {
  return (
    // ARIA roles rather than <table>, like the members table.
    <div aria-busy={!sites || undefined} aria-label="Archived sites" className="text-ui" role="table">
      <div role="rowgroup">
        <div className={cn(rowClass, "h-8 border-cms-line-strong", eyebrowClass)} role="row">
          <span className="min-w-0 flex-1" role="columnheader">Site</span>
          <span className={columns.archived} role="columnheader">Archived</span>
          <span className={columns.archivedBy} role="columnheader">Archived by</span>
          <span className={columns.actions} role="columnheader"><span className="sr-only">Actions</span></span>
        </div>
      </div>
      <div role="rowgroup">
        {sites ? sites.map((site) => (
          <div className={cn(rowClass, "h-14 last:border-b-0")} key={site.slug} role="row">
            <div className="flex min-w-0 flex-1 items-center gap-2" role="cell">
              <Avatar name={site.name} shape="workspace" size="md" />
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate font-medium text-cms-text">{site.name}</span>
                <span className="truncate text-cms-subtle">{site.siteUrl ? websiteHost(site.siteUrl) : "CMS only"}</span>
              </div>
            </div>
            <div className={cn(columns.archived, "flex flex-col gap-0.5 text-cms-muted")} role="cell">
              {formatDateTime(site.archivedAt, { dateOnly: true })}
              {/* Phones have no room for the third column. */}
              <span className="truncate text-cms-subtle sm:hidden">{site.archivedBy}</span>
            </div>
            <div className={cn(columns.archivedBy, "truncate text-cms-muted")} role="cell">{site.archivedBy ?? "—"}</div>
            <div className={columns.actions} role="cell">
              <CardMenu
                items={[{ label: "Restore", icon: <ArrowCounterClockwiseIcon aria-hidden="true" size={13} />, onSelect: () => onRestore(site) }]}
                label={`${site.name} actions`}
                triggerRef={triggerRef(site.slug)}
              />
            </div>
          </div>
        )) : Array.from({ length: 4 }, (_, index) => (
          <div aria-hidden="true" className={cn(rowClass, "h-14 last:border-b-0")} key={index}>
            <Skeleton className="size-9 rounded-cms" />
            <span className="flex flex-1 flex-col gap-1.5"><Skeleton className="h-2.5 w-28" /><Skeleton className="h-2 w-40 max-w-full" /></span>
            <span className={columns.archived}><Skeleton className="h-2.5 w-18" /></span>
            <span className={columns.archivedBy}><Skeleton className="h-2.5 w-22.5" /></span>
            <span className={columns.actions} />
          </div>
        ))}
      </div>
    </div>
  );
}
