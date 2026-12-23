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
