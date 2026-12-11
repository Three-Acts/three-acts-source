import { useEffect, useId, useMemo, useRef, useState, type MouseEvent, type ReactElement } from "react";
import { shopConfig } from "@three-acts/authoring/commerce";
import { Check, CircleAlert } from "lucide-react";
import { cn } from "../../lib/class-names";
import { discountStatus, discountStatusLabels, discountStatusTones, formatDiscountAmount, type CmsCollectionSummary, type CmsField, type CmsRecord, type ListColumn } from "../../cms/types";
import { formatDateTime } from "../../lib/format";
import { getRecordTitle, sourceDescription } from "../../lib/records";
import { formatCellMoney, formatCellNumber, selectOptionLabel, sitePath } from "../../lib/table-values";
import { useReferenceLabels, type ReferenceLabels } from "../../hooks/use-reference-labels";
import { resolveReferenceLabel } from "../../lib/reference-labels";
import { EmptyState } from "../dashboard/empty-state";
import type { DashboardIconName } from "../dashboard/dashboard-icon";
import { Button, Checkbox, columnHeaderClass, insetFocusRing, ScrollArea, StatusBadge, Tooltip } from "../atoms";

type RecordTableProps = {
  collection: CmsCollectionSummary;
  /**
   * Focus this record's row once it is in the table (e.g. on Back to table),
   * making it the grid's tab stop and scrolling it into view. Applied once per
   * id, so later re-renders never pull focus back; clearing the prop (or a
   * remount) re-arms it, so the same id can be focused again next time.
   */
  focusRecordId?: string;
  /** What an empty collection shows instead of the generic "No records yet" (Forms, People). */
  empty?: { icon: DashboardIconName | ReactElement; title: string; description: string };
  /** Whether `records` is already filtered by a search query — changes the empty-state copy. */
  hasSearch?: boolean;
  isLoading: boolean;
  /** Offered in the no-results state when a search or filter is hiding records. */
  onResetView?: () => void;
  onSelectRecord: (recordId: string) => void;
  onToggleSelectAll: (selected: boolean) => void;
  onToggleSelected: (recordId: string) => void;
  records: CmsRecord[];
  selectedIds: Set<string>;
  selectionMode: boolean;
};

/**
 * Rows are the grid's focus targets, so their focus ring is drawn inset
 * (`insetFocusRing`): the scroll viewport clips anything outside a row's box,
 * and the sticky column header would cover the first row's top edge. A row
 * background carries focus as well, and `scroll-mt-8` keeps a focused row
 * clear of the sticky header when arrow keys scroll it into view.
 */
const rowFocusClass = cn("scroll-mt-8 focus-visible:bg-cms-surface focus-visible:text-cms-text", insetFocusRing);

export function RecordTable({
  collection,
  empty,
  focusRecordId,
  hasSearch,
  isLoading,
  onResetView,
  onSelectRecord,
  onToggleSelectAll,
  onToggleSelected,
  records,
  selectedIds,
  selectionMode
}: RecordTableProps) {
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const appliedFocusIdRef = useRef<string | null>(null);
  const references = useReferenceLabels(collection);
  const instructionsId = useId();
  const tabStopId = records.some((record) => record.id === focusedId) ? focusedId : records[0]?.id;
  const columns = collection.listColumns;
  const fieldsByKey = useMemo(() => new Map(collection.fields.map((field) => [field.key, field])), [collection.fields]);
  const columnTemplate = columns.map((column) => column.width ?? "minmax(var(--spacing-col-min), 1fr)").join(" ");
  const gridTemplateColumns = selectionMode ? `var(--spacing-select-col) ${columnTemplate}` : columnTemplate;
  const allSelected = records.length > 0 && records.every((record) => selectedIds.has(record.id));
  const someSelected = records.some((record) => selectedIds.has(record.id));

  // Focusing the row runs its onFocus, which makes it the roving tab stop.
  useEffect(() => {
    if (!focusRecordId) {
      appliedFocusIdRef.current = null;
      return;
    }
    if (isLoading || appliedFocusIdRef.current === focusRecordId || records.length === 0) {
      return;
    }
    appliedFocusIdRef.current = focusRecordId;
    const row = Array.from(gridRef.current?.querySelectorAll<HTMLElement>("[data-record-id]") ?? []).find(
      (candidate) => candidate.dataset.recordId === focusRecordId
    );
    if (row) {
      row.focus({ preventScroll: true });
      row.scrollIntoView({ block: "center" });
    }
  }, [focusRecordId, isLoading, records]);

  if (isLoading) {
    return <div className="flex-1 p-4 text-ui text-cms-subtle">Loading records…</div>;
  }

  if (records.length === 0) {
    return (
      <div className="grid flex-1 place-items-center p-8 text-center">
        {hasSearch ? (
          <div className="grid justify-items-center gap-2">
            <p className="m-0 text-ui text-cms-muted">No {collection.label.toLowerCase()} match this view.</p>
            <p className="m-0 text-micro text-cms-subtle">Try a different search or status.</p>
            {onResetView ? <Button onClick={onResetView}>Clear search and filters</Button> : null}
          </div>
        ) : empty ? (
          <div className="w-full px-2">
            <EmptyState description={empty.description} icon={empty.icon} title={empty.title} />
          </div>
        ) : (
          <div className="grid gap-1">
            <p className="m-0 text-ui text-cms-subtle">No records yet.</p>
            <p className="m-0 text-micro text-cms-subtle">{sourceDescription(collection) ?? "Create one or import a CSV."}</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <ScrollArea className="min-h-0 flex-1">
      <p className="sr-only" id={instructionsId}>Use Up and Down arrows to move between records, Home and End for the first and last record, and Enter to open or select a record.</p>
      <div
        aria-describedby={instructionsId}
        aria-label={`${collection.label} table`}
        aria-rowcount={records.length + 1}
        className="records-grid min-w-full lg:min-w-245"
        data-selection-mode={selectionMode || undefined}
        ref={gridRef}
        role="grid"
      >
        <div
          className={cn(columnHeaderClass, "sticky top-0 z-10 grid bg-cms-bg")}
          role="row"
          style={{ gridTemplateColumns }}
        >
          {selectionMode ? (
            <div className="flex items-center justify-center" role="columnheader">
              <Checkbox ariaLabel="Select all" checked={allSelected} indeterminate={someSelected && !allSelected} onChange={onToggleSelectAll} />
            </div>
          ) : null}
          {columns.map((column) => (
            <div className={cn("min-w-0 truncate px-3", isNumericColumn(column) && "text-right")} key={column.key} role="columnheader">
              {column.label}
            </div>
          ))}
        </div>
        {records.map((record) => {
          const selected = selectedIds.has(record.id);

          function activate() {
            if (selectionMode) {
              onToggleSelected(record.id);
            } else {
              onSelectRecord(record.id);
            }
          }

          return (
            <div
              aria-selected={selectionMode ? selected : undefined}
              className={cn(
                "grid min-h-10 w-full cursor-pointer items-center border-b border-cms-line text-left text-ui text-cms-muted transition-colors",
                "hover:bg-cms-surface hover:text-cms-text",
                selected && "bg-cms-raised text-cms-text",
                rowFocusClass
              )}
              key={record.id}
              data-record-id={record.id}
              onFocus={() => setFocusedId(record.id)}
              onClick={activate}
              onKeyDown={(event) => {
                if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
                  event.preventDefault();
                  const rows = Array.from(event.currentTarget.parentElement?.querySelectorAll<HTMLElement>("[data-record-id]") ?? []);
                  const index = rows.indexOf(event.currentTarget);
                  const next = event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1 : Math.max(0, Math.min(rows.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)));
                  rows[next]?.focus();
                }
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  activate();
                }
              }}
              role="row"
              style={{ gridTemplateColumns }}
              tabIndex={record.id === tabStopId ? 0 : -1}
            >
              {selectionMode ? (
                <span className="flex items-center justify-center" role="gridcell">
                  {/* Presentational mirror of the Checkbox atom — a real checkbox
                      cannot nest inside the focusable row. */}
                  <span
                    aria-hidden="true"
                    className={cn(
                      "grid size-4 place-items-center rounded-cms-sm border",
                      selected ? "border-cms-accent bg-cms-accent text-cms-accent-ink" : "border-cms-track text-transparent"
                    )}
                  >
                    <Check size={11} strokeWidth={3} />
                  </span>
                </span>
              ) : null}
              {columns.map((column) => (
                <span
                  className={cn(
                    "min-w-0 truncate px-3",
                    isNumericColumn(column) && "text-right",
                    (isNumericColumn(column) || column.valueType === "datetime") && "tabular-nums",
                    // The badge is a flex row (glyph, label, marker); centre it on the row like plain text.
                    isStatusColumn(column) && "flex items-center"
                  )}
                  key={column.key}
                  onMouseEnter={revealTruncatedText}
                  role="gridcell"
                >
                  {renderColumnValue(collection, record, column, fieldsByKey.get(column.key), references)}
                </span>
              ))}
            </div>
          );
        })}
      </div>
    </ScrollArea>
  );
}

function isStatusColumn(column: ListColumn) {
  return column.key === "publishStatus" || column.valueType === "status" || column.valueType === "badge" || column.valueType === "discount-status";
}

function isNumericColumn(column: ListColumn) {
  return column.valueType === "number" || column.valueType === "currency" || column.valueType === "usage" || column.valueType === "discount-amount";
}

/**
 * A cell cut off by its column shows its full text as a native tooltip on
 * hover. Measured on hover rather than per render, so only cells that are
 * actually truncated get one; the full text is in the cell (and so the row's
 * accessible name) either way.
 */
function revealTruncatedText(event: MouseEvent<HTMLElement>) {
  const cell = event.currentTarget;
  if (cell.scrollWidth > cell.clientWidth || cell.scrollHeight > cell.clientHeight) {
    cell.title = cell.textContent ?? "";
  } else {
    cell.removeAttribute("title");
  }
}

function renderColumnValue(collection: CmsCollectionSummary, record: CmsRecord, column: ListColumn, field: CmsField | undefined, references: ReferenceLabels) {
  const { key, valueType } = column;

  if (key === "publishStatus" || valueType === "status") {
    return <StatusBadge live={Boolean(record.liveValues)} status={record.publishStatus} />;
  }

  const value = key === "createdAt" || key === "modifiedAt" ? record[key] : record.values[key];

  if (valueType === "datetime") {
    return formatDateTime(String(value ?? ""), { dateOnly: column.dateOnly }) || column.emptyLabel || "";
  }

  if (valueType === "discount-amount") {
    return formatDiscountAmount(record.values, shopConfig.currency);
  }

  if (valueType === "boolean") {
    return value ? "Yes" : "No";
  }

  if (valueType === "currency") {
    return formatCellMoney(value, column.currencyField ? record.values[column.currencyField] : undefined);
  }

  if (valueType === "number") {
    return formatCellNumber(value);
  }

  if (valueType === "usage") {
    const limit = column.limitField ? Number(record.values[column.limitField] ?? 0) : 0;
    const used = formatCellNumber(value ?? 0);
    return limit > 0 ? `${used} / ${formatCellNumber(limit)}` : used;
  }

  if (valueType === "discount-status") {
    const status = discountStatus(record.values);
    return <StatusBadge label={discountStatusLabels[status]} tone={discountStatusTones[status]} />;
  }

  if (valueType === "badge") {
    const label = selectOptionLabel(field, value);
    return label ? <StatusBadge label={label} tone={column.tones?.[String(value)] ?? "neutral"} /> : null;
  }

  if (references.columns.has(key)) {
    return <ReferenceCell loading={references.loading.has(key)} resolved={resolveReferenceLabel(references.indexes.get(key), value)} />;
  }

  if (key === collection.titleField) {
    // The title is the handle you scan the table by, so it gets full contrast.
    const title = getRecordTitle(collection, record);
    const isPlaceholder = !value;
    return <span className={cn("font-medium", isPlaceholder ? "text-cms-subtle italic" : "text-cms-text")}>{isPlaceholder || valueType !== "path" ? title : sitePath(title)}</span>;
  }

  if (valueType === "path") {
    return sitePath(String(value ?? ""));
  }

  // Select fields show the label editors see in the form, not the stored value.
  return selectOptionLabel(field, value);
}

/**
 * A reference column shows the target record's title. While the target loads
 * the cell keeps its single line (skeleton bar) so rows never change height;
 * a value the target no longer has stays visible with a marker and tooltip.
 */
function ReferenceCell({ loading, resolved }: { loading: boolean; resolved: ReturnType<typeof resolveReferenceLabel> }) {
  if (resolved.kind === "empty") return null;
  if (resolved.kind === "label") return <span>{resolved.label}</span>;
  if (resolved.kind === "raw" && loading) {
    return (
      <span aria-busy="true" className="inline-flex h-4 items-center align-middle">
        <span aria-hidden="true" className="h-2.5 w-24 max-w-full rounded-cms-sm bg-cms-line motion-safe:animate-pulse" />
        <span className="sr-only">{resolved.value}</span>
      </span>
    );
  }
  if (resolved.kind === "raw") return <span>{resolved.value}</span>;
  return (
    <Tooltip content={`No record named "${resolved.value}" exists in the related collection. The saved value is kept.`}>
      <span className="inline-flex max-w-full items-center gap-1.5 align-middle italic text-cms-subtle">
        <CircleAlert aria-hidden="true" className="shrink-0 text-cms-draft" size={12} />
        <span className="truncate">{resolved.value}</span>
        <span className="sr-only">(missing reference)</span>
      </span>
    </Tooltip>
  );
}
