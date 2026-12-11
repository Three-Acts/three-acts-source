import { cn } from "../../lib/class-names";

const button = <span className="grid size-8 shrink-0 place-items-center"><span className="size-3.5 rounded-cms-sm bg-cms-raised" /></span>;
const separator = <span className="mx-1 h-5 w-px bg-cms-line-strong" />;

/**
 * Non-interactive stand-in with the editor's exact footprint while its chunk
 * loads, so the form does not jump when the toolbar and content appear.
 */
export function RichTextSkeleton({ compact, readOnly }: { compact?: boolean; readOnly?: boolean }) {
  return (
    <div aria-busy="true" className="rounded-cms border border-cms-line-strong bg-cms-surface shadow-cms-well" role="status">
      <span className="sr-only">Loading editor…</span>
      {readOnly ? null : (
        <div aria-hidden="true" className="flex flex-wrap items-center gap-0.5 rounded-t-cms border-b border-cms-line-strong px-1 py-1">
          {/* Mirrors the editor toolbar: text styles (one group) | bold, italic, code, link | lists, quote | undo, redo. */}
          <span className="flex items-center gap-0.5">{button}{button}{button}</span>
          {separator}{button}{button}{button}{button}
          {separator}{button}{button}{button}
          {separator}{button}{button}
        </div>
      )}
      <div aria-hidden="true" className={cn("grid content-start gap-3 px-3.5 pb-4 pt-3", compact ? "min-h-30" : "min-h-72")}>
        <span className="h-3 w-3/4 rounded-cms-sm bg-cms-raised" />
        <span className="h-3 w-full rounded-cms-sm bg-cms-raised" />
        <span className="h-3 w-2/3 rounded-cms-sm bg-cms-raised" />
      </div>
    </div>
  );
}
