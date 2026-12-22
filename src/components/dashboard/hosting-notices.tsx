import { WarningCircleIcon } from "@phosphor-icons/react";
import type { ClientSite } from "../../cms/resolve-backend";
import { Button } from "../atoms";
import { hostingProblem, hostingProblemTitle, needsRetry } from "./site-text";

/** Sites whose hosting setup stopped: what went wrong, and the one thing to do about it. */
export function HostingNotices({ onRetry, retrying, sites }: { onRetry: (site: ClientSite) => void; retrying?: string; sites: ClientSite[] }) {
  const stopped = sites.filter(needsRetry);
  if (!stopped.length) return null;
  return (
    <ul aria-label="Sites that need attention" className="m-0 flex list-none flex-col gap-2 p-0">
      {stopped.map((site) => (
        <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-cms-lg border border-cms-line-strong bg-cms-surface px-4 py-3.5" key={site.slug}>
          <span className="flex min-w-0 flex-1 basis-60 items-start gap-2 text-ui">
            <WarningCircleIcon aria-hidden="true" className="mt-0.5 shrink-0 text-cms-draft" size={14} />
            <span className="flex min-w-0 flex-col gap-0.5 wrap-anywhere">
              <span className="font-medium text-cms-text">{hostingProblemTitle(site)}</span>
              <span className="text-cms-muted">{hostingProblem(site.hosting!)}</span>
            </span>
          </span>
          <Button aria-label={`Retry setup for ${site.name}`} disabled={Boolean(retrying)} onClick={() => onRetry(site)}>
            {retrying === site.slug ? "Retrying…" : "Retry setup"}
          </Button>
        </li>
      ))}
    </ul>
  );
}
