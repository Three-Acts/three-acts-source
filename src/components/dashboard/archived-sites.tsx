import { useState } from "react";
import type { ClientWorkspace } from "../../cms/resolve-backend";
import { formatDateTime } from "../../lib/format";
import { Button } from "../atoms";

type ArchivedSite = NonNullable<ClientWorkspace["archivedSites"]>[number];

/** Sites out of use but kept, newest first, each with Restore. */
export function ArchivedSites({ onRestore, sites }: { onRestore: (site: ArchivedSite) => Promise<void>; sites: ArchivedSite[] }) {
  const [restoring, setRestoring] = useState<string>();

  async function restore(site: ArchivedSite) {
    setRestoring(site.slug);
    await onRestore(site);
    setRestoring(undefined);
    // The row is gone once restored, and its button with it.
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) document.querySelector<HTMLElement>("main h1")?.focus();
    });
  }

  return (
    <section aria-labelledby="archived-sites" className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 className="m-0 text-ui-lg font-semibold" id="archived-sites">Archived sites</h2>
        <p className="m-0 text-ui text-cms-muted">Nobody can open these in Source. Restore a site to use it again with its content, access and settings.</p>
      </div>
      <ul className="m-0 list-none divide-y divide-cms-line rounded-cms-lg border border-cms-line-strong bg-cms-surface p-0">
        {sites.map((site) => (
          <li className="flex min-h-14 items-center justify-between gap-4 py-2.5 pl-4 pr-3 text-ui" key={site.slug}>
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium text-cms-text">{site.name}</span>
              <span className="truncate text-cms-subtle">Archived {formatDateTime(site.archivedAt, { dateOnly: true })}</span>
            </span>
            <Button aria-label={`Restore ${site.name}`} disabled={Boolean(restoring)} onClick={() => void restore(site)}>
              {restoring === site.slug ? "Restoring…" : "Restore"}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
