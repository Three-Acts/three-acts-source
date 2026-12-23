import { useEffect, useId, useRef } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import type { CmsCollectionSummary, CmsRecord } from "../../cms/types";
import { sitePath } from "../../lib/table-values";
import { recordNoun, singularize } from "../../lib/format";
import { canCreate, getRecordTitle, hasPublishWorkflow } from "../../lib/records";
import { BareIconButton, columnHeaderClass, currentRowBarClass, insetFocusRing, Bar, ScrollArea, StatusBadge, statusSummary, Tooltip } from "../atoms";
import { LoadFailure, type LeadingRow } from "./record-table";

type RecordListPaneProps = {
  collection: CmsCollectionSummary;
  /** Rows above the records that aren't records themselves. */
  leading?: LeadingRow[];
  /** Why the records couldn't be read. */
  loadError?: string | null;
  onRetry?: () => void;
  onCreate: () => void;
  onSelectLeading?: (id: string) => void;
  onSelectRecord: (recordId: string) => void;
  records: CmsRecord[];
  /** The open record or leading row. */
  selectedRecordId: string;
  /** The header's title when the list is a narrower view than the collection ("Contact"). */
  title?: string;
};

const rowClass = (selected: boolean) => cn(
  "relative flex min-h-11 w-full items-start gap-2 border-b border-cms-line px-3 py-2 text-left text-ui leading-snug transition-colors xl:min-h-9",
  selected ? cn("bg-cms-raised font-medium text-cms-text", currentRowBarClass) : "text-cms-muted hover:bg-cms-surface hover:text-cms-text",
  insetFocusRing
);

// The narrow list pane a record's editor opens beside: the table "collapses"
// to its title column, so the header (40px) and column-header (32px) bands
// land at the same heights as the full table view — see Bar and
// columnHeaderClass. Titles stay on one line, cut off with an ellipsis, and
// publish-workflow collections show each record's status the way the page
// list does: the compact StatusBadge (shape + colour, plus the Live marker)
// at the row's end, the full status in a tooltip on hover or focus, and an
// accessible description, so the button's name stays the title.
export function RecordListPane({ collection, leading, loadError, onRetry, onCreate, onSelectLeading, onSelectRecord, records, selectedRecordId, title = collection.label }: RecordListPaneProps) {
  const redirects = collection.id === "redirect-rules";
  const columnLabel = collection.listColumns[0]?.label ?? "Name";
  const newLabel = `New ${singularize(collection.label)}`;
  const publishable = hasPublishWorkflow(collection);
  const idPrefix = useId();
  const selectedRow = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selectedRow.current?.scrollIntoView({ block: "nearest" });
  }, [selectedRecordId]);

  return (
    <div className="flex min-h-0 flex-1 flex-col outline-none" data-list-region="" tabIndex={-1}>
      <Bar
        end={
          canCreate(collection) ? (
            <Tooltip content={newLabel}>
              <BareIconButton aria-label={newLabel} onClick={onCreate}>
                <PlusIcon aria-hidden="true" size={15} />
              </BareIconButton>
            </Tooltip>
          ) : null
        }
        render={<header />}
        start={<h1 className="m-0 min-w-0 truncate text-title font-semibold text-cms-text">{title}</h1>}
      />
      <div className={cn(columnHeaderClass, "flex justify-between px-3")}>
        <span>{redirects ? "Source → Target" : columnLabel}</span>
        {publishable ? <span>Status</span> : null}
      </div>
      {loadError ? <LoadFailure className="p-4" error={loadError} noun={recordNoun(collection, 2)} onRetry={onRetry!} /> : <ScrollArea className="min-h-0 flex-1">
        <ul aria-label={`${collection.label} records`} className="m-0 list-none p-0">
          {leading?.map(({ badge, id, summary, title: rowTitle }) => {
            const selected = id === selectedRecordId;
            return (
              <li className="relative" key={id}>
                <Tooltip content={summary} side="right">
                  <button
                    aria-current={selected ? "true" : undefined}
                    aria-describedby={`${idPrefix}-${id}-status`}
                    className={rowClass(selected)}
                    onClick={() => onSelectLeading?.(id)}
                    ref={selected ? selectedRow : undefined}
                    type="button"
                  >
                    <span className="min-w-0 flex-1 truncate">{rowTitle}</span>
                    <span className="flex h-[1.375em] shrink-0 items-center">{badge}</span>
                  </button>
                </Tooltip>
                <span className="sr-only" id={`${idPrefix}-${id}-status`}>{summary}</span>
              </li>
            );
          })}
          {records.map((record) => {
            const rowTitle = redirects && record.values.sourcePath ? sitePath(String(record.values.sourcePath)) : getRecordTitle(collection, record);
            const selected = record.id === selectedRecordId;
            const statusId = `${idPrefix}-${record.id}-status`;
            const summary = publishable ? statusSummary(record.publishStatus, Boolean(record.liveValues)) : "";
            const row = (
              <button
                aria-current={selected ? "true" : undefined}
                aria-describedby={publishable ? statusId : undefined}
                className={rowClass(selected)}
                onClick={() => onSelectRecord(record.id)}
                ref={selected ? selectedRow : undefined}
                type="button"
              >
                {redirects ? (
                  <span className="grid min-w-0 flex-1 gap-1">
                    <span className="truncate text-cms-text" title={rowTitle}>{rowTitle}</span>
                    <span className="truncate font-normal text-cms-muted" title={String(record.values.targetUrl || "")}>
                      → {String(record.values.targetUrl || "No target")}
                    </span>
                  </span>
                ) : <span className="min-w-0 flex-1 truncate">{rowTitle}</span>}
                {collection.id === "form-submissions" && record.values.unread === "yes" ? <span className="font-medium text-cms-text">Unread</span> : null}
                {publishable ? (
                  // One line-height tall, so the glyph centres on the title's first line.
                  <span className="flex h-[1.375em] shrink-0 items-center">
                    <StatusBadge compact live={Boolean(record.liveValues)} status={record.publishStatus} />
                  </span>
                ) : null}
              </button>
            );

            return (
              // `relative`: the sr-only status label is absolutely positioned and must
              // stay inside the scroll viewport, or it stretches the workspace's
              // scrollable area and focusing a field scrolls the whole page.
              <li className="relative" key={record.id}>
                {publishable ? <Tooltip content={summary} side="right">{row}</Tooltip> : row}
                {/* Outside the button so it describes it without joining its name. */}
                {publishable ? <span className="sr-only" id={statusId}>{summary}</span> : null}
              </li>
            );
          })}
        </ul>
      </ScrollArea>}
    </div>
  );
}
