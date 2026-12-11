import type { CmsRecord } from "../../cms/types";
import { statusShortLabels, statusSummary, Tooltip } from "../atoms";

/** A linked record's publish status ("Published"), with the live dot when a published version is on the site. */
export function ReferenceStatus({ live, status }: { live?: boolean; status: CmsRecord["publishStatus"] }) {
  const summary = statusSummary(status, Boolean(live));
  const pending = live && (status === "draft" || status === "queued_to_publish");
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-ui text-cms-muted" title={summary}>
      <span>{statusShortLabels[status]}</span>
      {pending ? (
        <Tooltip content="A published version is on the site. These changes aren't live until published.">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-cms-success forced-colors:forced-color-adjust-none forced-colors:bg-[Highlight]" />
        </Tooltip>
      ) : null}
      {pending ? <span className="sr-only">, live version on the site</span> : null}
    </span>
  );
}
