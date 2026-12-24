import { useState } from "react";
import { ArchiveIcon } from "@phosphor-icons/react";
import { workspacePath } from "../cms/workspace-paths";
import { Button } from "../components/atoms";
import { ArchivedCount, ArchivedSitesTable, EmptyState, PageHeader, linkClick, type ArchivedSite, type Navigate } from "../components/dashboard";
import { useMemberFocus } from "../components/dashboard/use-member-focus";
import { matchesQuery } from "../lib/matches-query";
import type { DirectoryWorkspace } from "./workspaces-dashboard";

type ArchivedSitesPageProps = {
  failed: boolean;
  navigate: Navigate;
  onRestore: (site: ArchivedSite) => void;
  onRetry: () => void;
  /** Undefined while the directory loads, or when it couldn't. */
  workspace?: DirectoryWorkspace;
  workspaceSlug: string;
};

/** A workspace's archived sites, away from the ones in use: search, and Restore in each row's menu. */
export function ArchivedSitesPage({ failed, navigate, onRestore, onRetry, workspace, workspaceSlug }: ArchivedSitesPageProps) {
  const [query, setQuery] = useState("");
  const overview = workspacePath(workspace?.slug ?? workspaceSlug);
  const refused = Boolean(workspace && !workspace.capabilities.manageSites);
  const archived = workspace?.archivedSites ?? [];
  const shown = archived.filter((site) => matchesQuery(query, site.name, site.slug, site.siteUrl));
  const focus = useMemberFocus(shown.map(({ slug }) => slug), false);
  const back = <Button onClick={() => navigate(overview)}>Back to sites</Button>;

  return (
    <>
      <PageHeader
        back={{ href: overview, label: "Back to sites", onOpen: linkClick(overview, navigate) }}
        description={archived.length ? <ArchivedCount count={archived.length} /> : undefined}
        kind="tab"
        search={failed || (workspace && !archived.length) || refused ? undefined : { label: "Find an archived site", placeholder: "Find an archived site", query, onQuery: setQuery, disabled: !workspace }}
        title="Archived sites"
        titleRef={focus.heading}
      />
      {failed ? (
        <EmptyState action={<Button onClick={onRetry}>Try again</Button>} description="Check your connection and try again. Nothing you’ve saved is affected." icon="warning-circle" title="Archived sites couldn’t load" />
      ) : refused ? (
        <EmptyState action={back} description="Only workspace admins can see and restore archived sites. Ask one of them if you need one back." icon="lock" title="You can’t open archived sites" />
      ) : workspace && !archived.length ? (
        <EmptyState action={back} description="Archive a site from its options on the overview. It’s kept here until you restore it." icon={<ArchiveIcon aria-hidden="true" size={16} />} title="No archived sites" />
      ) : workspace && !shown.length ? (
        <EmptyState action={<Button onClick={() => setQuery("")}>Clear search</Button>} description={<>Nothing matches “{query.trim()}”. Search by name or website address.</>} icon="magnifying-glass" title="No results" />
      ) : (
        <ArchivedSitesTable onRestore={onRestore} sites={workspace && shown} triggerRef={focus.trigger} />
      )}
    </>
  );
}
