import type { ContentFailure } from "./content-errors";
import { Button } from "../atoms";

/** Loading, or why it didn't load, in place of a dialog's or section's content. */
export function ContentStatus({ failure, label, onRetry }: { failure?: ContentFailure; label: string; onRetry: () => void }) {
  if (!failure) return <p className="m-0 text-ui text-cms-muted" role="status">{label}</p>;
  return (
    <div className="flex flex-col items-start gap-3 text-ui">
      <p className="m-0 text-cms-text" role="alert">{failure.message}</p>
      {failure.final ? null : <Button onClick={onRetry}>Try again</Button>}
    </div>
  );
}

/** A refused save, above the form it belongs to. */
export function SaveFailure({ failure, onReload }: { failure: ContentFailure; onReload: () => void }) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-cms border border-cms-danger px-3 py-2 text-ui text-cms-text" role="alert">
      <p className="m-0 min-w-0 flex-1 basis-60">{failure.message}</p>
      {failure.stale ? <Button onClick={onReload}>Load latest</Button> : null}
    </div>
  );
}
