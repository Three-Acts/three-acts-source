import { memo, useCallback, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactElement, type ReactNode } from "react";
import { shopConfig } from "@three-acts/authoring/commerce";
import { CaretLeftIcon, CaretRightIcon, CheckIcon, ImageIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { articlePageSize, type ArticlePage } from "../../workspace/article-pages";
import { cn } from "../../lib/class-names";
import { discountStatus, discountStatusLabels, discountStatusTones, formatDiscountAmount, parseFileValue, parseImageValue, parseVideoValue, type CmsCollectionSummary, type CmsField, type CmsRecord, type ListColumn } from "../../cms/types";
import { formatDateTime, inSentence, recordNoun } from "../../lib/format";
import { isTestPayment } from "../../lib/order-editor";
import { getRecordTitle, sourceDescription } from "../../lib/records";
import { formatCellMoney, formatCellNumber, linkLabel, selectOptionLabel, sitePath, tableColumns } from "../../lib/table-values";
import { useReferenceLabels, type ReferenceLabels } from "../../hooks/use-reference-labels";
import { resolveReferenceLabel } from "../../lib/reference-labels";
import { EmptyState } from "../dashboard/empty-state";
import type { DashboardIconName } from "../dashboard/dashboard-icon";
import { fileNameFromMedia } from "../atoms/file-utils";
import { Button, Checkbox, columnHeaderClass, IconButton, insetFocusRing, ScrollArea, StatusBadge, Tooltip } from "../atoms";

/**
 * A row above a collection's records that isn't one of them, like a payment
 * without an order. It opens as a record does, but it can't be selected and no
 * count, sort or export includes it.
 */
export type LeadingRow = {
  id: string;
  /** What the narrow list calls it, where there are no columns. */
  title: string;
  /** Its state in words, and as a glyph for the narrow list. */
  summary: string;
  badge: ReactNode;
  /** The table's cells, by column key. */
  cells: Record<string, ReactNode>;
};

type RecordTableProps = {
  collection: CmsCollectionSummary;
  leading?: LeadingRow[];
  page?: ArticlePage & { load: (offset: number) => void };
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
  /** Why the records couldn't be read, shown instead of an empty table. */
  loadError?: string | null;
  onRetry?: () => void;
  /** Offered in the no-results state when a search or filter is hiding records. */
  onResetView?: () => void;
  onSelectLeading?: (id: string) => void;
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

const rowClass = "grid min-h-10 w-full items-center border-b border-cms-line text-left text-ui text-cms-muted transition-colors";
const openableRowClass = cn("cursor-pointer hover:bg-cms-surface hover:text-cms-text", rowFocusClass);

type Move = (offset: number, edge: "first" | "last") => void;
const NO_ROWS: LeadingRow[] = [];

export function RecordTable(props: RecordTableProps) {
  if (props.page) return <ArticleTable {...props} page={props.page} />;
  return <RecordGrid {...props} />;
}

function ArticleTable(props: RecordTableProps & { page: NonNullable<RecordTableProps["page"]> }) {
  const { collection, isLoading, page, records, selectionMode } = props;
  const { error, offset, total } = page;
  const table = useRef<HTMLDivElement>(null);
  const destination = useRef<"first" | "last" | null>(null);
  const move: Move = (next, edge) => {
    destination.current = edge;
    // A stable focus target while the old row and controls are replaced.
    table.current?.focus({ preventScroll: true });
    page.load(next);
  };
  useEffect(() => {
    if (isLoading || !destination.current) return;
    const edge = destination.current;
    destination.current = null;
    if (document.activeElement !== table.current) return;
    const rows = table.current?.querySelectorAll<HTMLElement>("[data-record-id]");
    const target = error ? table.current?.querySelector<HTMLElement>("button") : rows?.[edge === "first" ? 0 : rows.length - 1];
    target?.focus();
  }, [error, isLoading, records]);
  const count = total > articlePageSize ? `${offset + 1}–${offset + records.length} of ${total}` : String(total);
  const elsewhere = props.selectedIds.size - records.filter((row) => props.selectedIds.has(row.id)).length;
  const returnRow = props.focusRecordId && !records.some((row) => row.id === props.focusRecordId) ? records[0]?.id : props.focusRecordId;
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col outline-none" ref={table} tabIndex={-1}>
        {error ? (
          <LoadFailure error={error} noun="articles" onRetry={() => move(offset, "first")} />
        ) : <RecordGrid {...props} move={move} focusRecordId={returnRow} />}
      </div>
      <footer data-toast-footer="" className="flex min-h-9 shrink-0 items-center gap-2 border-t border-cms-line px-3 text-ui tabular-nums text-cms-subtle">
        <span className="mr-auto" role="status">
          {isLoading || error ? null : total === collection.count
            ? `${count} ${total === 1 ? "article" : "articles"}`
            : `${count} ${total === 1 ? "match" : "matches"} · ${collection.count} total`}
        </span>
        {selectionMode && !error && !isLoading && total > articlePageSize ? (
          <span>{elsewhere ? `${elsewhere} selected on other pages · ` : ""}Checkbox selects this page</span>
        ) : null}
        <IconButton aria-label="Previous page" disabled={isLoading || offset === 0} onClick={() => move(offset - articlePageSize, "first")}>
          <CaretLeftIcon aria-hidden="true" size={13} />
        </IconButton>
        <IconButton aria-label="Next page" disabled={isLoading || offset + articlePageSize >= total} onClick={() => move(offset + articlePageSize, "first")}>
          <CaretRightIcon aria-hidden="true" size={13} />
        </IconButton>
      </footer>
    </>
  );
}

/** A list that couldn't be read. Never shown as empty: the records may well be there. */
export function LoadFailure({ className, error, noun, onRetry }: { className?: string; error: string; noun: string; onRetry: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  // Back after a Retry that failed too: focus returns to the button that was pressed.
  useEffect(() => {
    if (document.activeElement?.matches("[data-list-region]")) button.current?.focus();
  }, []);
  return (
    <div className={cn("grid flex-1 place-content-center justify-items-center gap-2 p-8 text-center text-ui text-cms-muted", className)}>
      <p className="m-0" role="alert">Couldn’t load {noun}. {error}</p>
      <Button
        onClick={(event) => {
          // The button leaves while the list is read: keep focus on the list.
          event.currentTarget.closest<HTMLElement>("[data-list-region]")?.focus();
          onRetry();
        }}
        ref={button}
      >
        Retry
      </Button>
    </div>
  );
}

function RecordGrid({
  collection,
  empty,
  focusRecordId,
  hasSearch,
  isLoading,
  leading = NO_ROWS,
  loadError,
  onResetView,
  onRetry,
  onSelectLeading,
  onSelectRecord,
  onToggleSelectAll,
  onToggleSelected,
  move,
  page,
  records: latest,
  selectedIds,
  selectionMode
}: RecordTableProps & { move?: Move }) {
  // Rendering many rows mustn't hold up typing in the search box. Rows from before
  // a load are never held over, and neither is an empty side: a list mustn't look
  // empty while it catches up. Whoever renders the table keys it by collection and
  // form, so another list's rows are never held over either.
  const view = useMemo(() => ({ isLoading, records: latest }), [isLoading, latest]);
  const deferred = useDeferredValue(view);
  const current = !page && !deferred.isLoading && deferred.records.length && latest.length;
  const records = current ? deferred.records : latest;
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const appliedFocusIdRef = useRef<string | null>(null);
  const columns = useMemo(() => tableColumns(collection), [collection]);
  const references = useReferenceLabels(useMemo(() => ({ ...collection, listColumns: columns }), [collection, columns]));
  const instructionsId = useId();
  // Leading rows can't be selected, so the keyboard passes them by while selecting.
  const rowIds = [...(selectionMode ? NO_ROWS : leading), ...records].map(({ id }) => id);
  const tabStopId = focusedId !== null && rowIds.includes(focusedId) ? focusedId : rowIds[0];
  const isEmpty = records.length === 0 && leading.length === 0;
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
    if (isLoading || appliedFocusIdRef.current === focusRecordId || isEmpty) {
      return;
    }
    appliedFocusIdRef.current = focusRecordId;
    const row = Array.from(gridRef.current?.querySelectorAll<HTMLElement>("[data-record-id]") ?? []).find(
      (candidate) => candidate.dataset.recordId === focusRecordId
    );
    if (row && (!page || !document.activeElement?.matches('input[type="search"]'))) {
      row.focus({ preventScroll: true });
      row.scrollIntoView({ block: "center" });
    }
  }, [focusRecordId, isEmpty, isLoading, page, records]);

  // Rows that arrive after a Retry take the focus it left on the list.
  useEffect(() => {
    const grid = gridRef.current;
    if (!isLoading && !loadError && grid && document.activeElement === grid.closest("[data-list-region]")) {
      grid.querySelector<HTMLElement>('[data-record-id][tabindex="0"]')?.focus();
    }
  }, [isLoading, loadError]);

  // Read through a ref, so that a row which hasn't changed isn't rendered again.
  const handlers = useRef<RowHandlers>(null!);
  useLayoutEffect(() => {
    handlers.current = { move, page, onSelectRecord, onToggleSelected, selectionMode };
  });
  const activate = useCallback((recordId: string) => {
    const current = handlers.current;
    if (current.selectionMode) current.onToggleSelected(recordId);
    else current.onSelectRecord(recordId);
  }, []);

  if (isLoading) {
    return <div className="flex-1 p-4 text-ui text-cms-subtle" role={page ? "status" : undefined}>Loading records…</div>;
  }

  if (loadError && onRetry) {
    return <LoadFailure error={loadError} noun={recordNoun(collection, 2)} onRetry={onRetry} />;
  }

  if (isEmpty) {
    return (
      <div className="grid flex-1 place-items-center p-8 text-center">
        {hasSearch ? (
          <div className="grid justify-items-center gap-2">
            <p className="m-0 text-ui text-cms-muted">No {inSentence(collection.label)} match this view.</p>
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
        aria-rowcount={(page?.total ?? records.length) + leading.length + 1}
        className="records-grid min-w-full lg:min-w-245"
        data-selection-mode={selectionMode || undefined}
        ref={gridRef}
        role="grid"
      >
        <div
          className={cn(columnHeaderClass, "sticky top-0 z-10 grid bg-cms-bg")}
          aria-rowindex={page ? 1 : undefined}
          role="row"
          style={{ gridTemplateColumns }}
        >
          {selectionMode ? (
            <div className="flex items-center justify-center" role="columnheader">
              <Checkbox ariaLabel={page ? "Select this page" : "Select all"} checked={allSelected} indeterminate={someSelected && !allSelected} onChange={onToggleSelectAll} />
            </div>
          ) : null}
          {columns.map((column) => (
            <div className={cn("min-w-0 truncate px-3", isNumericColumn(column) && "text-right")} key={column.key} role="columnheader">
              {column.label}
            </div>
          ))}
        </div>
        {leading.map((row) => (
          <div
            aria-disabled={selectionMode || undefined}
            className={cn(rowClass, selectionMode ? "opacity-50" : openableRowClass)}
            key={row.id}
            role="row"
            style={{ gridTemplateColumns }}
            {...(selectionMode ? {} : {
              "data-record-id": row.id,
              onClick: () => onSelectLeading?.(row.id),
              onFocus: () => setFocusedId(row.id),
              onKeyDown: (event: KeyboardEvent<HTMLElement>) => onRowKeyDown(event, () => onSelectLeading?.(row.id), page, move),
              tabIndex: row.id === tabStopId ? 0 : -1
            })}
          >
            {selectionMode ? <span role="gridcell" /> : null}
            {columns.map((column) => <Cell column={column} key={column.key}>{row.cells[column.key]}</Cell>)}
          </div>
        ))}
        {records.map((record, index) => (
          <RecordRow
            activate={activate}
            collection={collection}
            columns={columns}
            fieldsByKey={fieldsByKey}
            gridTemplateColumns={gridTemplateColumns}
            handlers={handlers}
            key={record.id}
            onFocus={setFocusedId}
            record={record}
            references={references}
            rowIndex={page ? page.offset + index + 2 : undefined}
            selected={selectedIds.has(record.id)}
            selectionMode={selectionMode}
            tabStop={record.id === tabStopId}
          />
        ))}
      </div>
    </ScrollArea>
  );
}

type RowHandlers = {
  move?: Move;
  page: RecordTableProps["page"];
  onSelectRecord: (recordId: string) => void;
  onToggleSelected: (recordId: string) => void;
  selectionMode: boolean;
};

function onRowKeyDown(event: KeyboardEvent<HTMLElement>, activate: () => void, page: RecordTableProps["page"], move?: Move) {
  if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
    event.preventDefault();
    const rows = Array.from(event.currentTarget.parentElement?.querySelectorAll<HTMLElement>("[data-record-id]") ?? []);
    const index = rows.indexOf(event.currentTarget);
    if (page && move) {
      const last = Math.floor((page.total - 1) / articlePageSize) * articlePageSize;
      if (event.key === "Home" && page.offset > 0) return move(0, "first");
      if (event.key === "End" && page.offset < last) return move(last, "last");
      if (event.key === "ArrowDown" && index === rows.length - 1 && page.offset < last) return move(page.offset + articlePageSize, "first");
      if (event.key === "ArrowUp" && index === 0 && page.offset > 0) return move(page.offset - articlePageSize, "last");
    }
    const next = event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1 : Math.max(0, Math.min(rows.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)));
    rows[next]?.focus();
  }
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    activate();
  }
}

type RecordRowProps = {
  activate: (recordId: string) => void;
  collection: CmsCollectionSummary;
  columns: ListColumn[];
  fieldsByKey: ReadonlyMap<string, CmsField>;
  gridTemplateColumns: string;
  handlers: { readonly current: RowHandlers };
  onFocus: (recordId: string) => void;
  record: CmsRecord;
  references: ReferenceLabels;
  rowIndex?: number;
  selected: boolean;
  selectionMode: boolean;
  tabStop: boolean;
};

const RecordRow = memo(function RecordRow({
  activate, collection, columns, fieldsByKey, gridTemplateColumns, handlers, onFocus, record, references, rowIndex, selected, selectionMode, tabStop
}: RecordRowProps) {
  return (
    <div
      aria-selected={selectionMode ? selected : undefined}
      aria-rowindex={rowIndex}
      className={cn(rowClass, openableRowClass, selected && "bg-cms-raised text-cms-text")}
      data-record-id={record.id}
      onFocus={() => onFocus(record.id)}
      onClick={() => activate(record.id)}
      onKeyDown={(event) => onRowKeyDown(event, () => activate(record.id), handlers.current.page, handlers.current.move)}
      role="row"
      style={{ gridTemplateColumns }}
      tabIndex={tabStop ? 0 : -1}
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
            <CheckIcon aria-hidden="true" size={11} weight="bold" />
          </span>
        </span>
      ) : null}
      {columns.map((column) => (
        <Cell column={column} key={column.key}>
          {renderColumnValue(collection, record, column, fieldsByKey.get(column.key), references)}
        </Cell>
      ))}
    </div>
  );
});

function Cell({ children, column }: { children: ReactNode; column: ListColumn }) {
  return (
    <span
      className={cn(
        "min-w-0 truncate px-3",
        isNumericColumn(column) && "text-right",
        (isNumericColumn(column) || column.valueType === "datetime") && "tabular-nums",
        // The badge is a flex row (glyph, label, marker); centre it on the row like plain text.
        isStatusColumn(column) && "flex items-center"
      )}
      onMouseEnter={revealTruncatedText}
      role="gridcell"
    >
      {children}
    </span>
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
    // Said first, so a narrow column never cuts it off. The tone isn't the success of real money.
    if (label && key === "paymentStatus" && isTestPayment(collection.id, record)) return <StatusBadge label={`Test · ${label}`} tone="neutral" />;
    return label ? <StatusBadge label={label} tone={column.tones?.[String(value)] ?? "neutral"} /> : null;
  }

  if (references.columns.has(key)) {
    return <ReferenceCell loading={references.loading.has(key)} resolved={resolveReferenceLabel(references.indexes.get(key), value)} />;
  }

  if (key === collection.titleField) {
    // The title is the handle you scan the table by, so it gets full contrast.
    const title = getRecordTitle(collection, record);
    if (collection.id === "form-submissions" && record.values.unread === "yes") {
      return <span className="font-semibold text-cms-text"><span className="mr-2 rounded-cms-sm bg-cms-raised px-1 text-ui">Unread</span>{title}</span>;
    }
    const isPlaceholder = !value;
    return <span className={cn("font-medium", isPlaceholder ? "text-cms-subtle italic" : "text-cms-text")}>{isPlaceholder || valueType !== "path" ? title : sitePath(title)}</span>;
  }

  if (valueType === "path") {
    return sitePath(String(value ?? ""));
  }

  if (field?.type === "image") {
    const image = parseImageValue(value);
    return <Thumbnail alt={image?.alt} key={image?.src} src={image?.src} />;
  }
  if (field?.type === "file" || field?.type === "video") {
    const media = field.type === "file" ? parseFileValue(value) : parseVideoValue(value);
    return media && fileNameFromMedia(media);
  }
  if (field?.type === "link") return linkLabel(value, field);

  // Select fields show the label editors see in the form, not the stored value.
  return selectOptionLabel(field, value);
}

/** A picture's cell. One that's missing or won't load keeps its place, so rows line up. */
function Thumbnail({ alt = "", src }: { alt?: string; src?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="grid size-6.5 place-items-center overflow-hidden rounded-cms-sm border border-cms-line bg-cms-raised text-cms-subtle">
      {src && !failed
        ? <img alt={alt} className="size-full object-cover" loading="lazy" onError={() => setFailed(true)} src={src} />
        : <><ImageIcon aria-hidden="true" size={14} /><span className="sr-only">{src ? "Picture not available" : "No picture"}</span></>}
    </span>
  );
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
        <WarningCircleIcon aria-hidden="true" className="shrink-0 text-cms-draft" size={12} />
        <span className="truncate">{resolved.value}</span>
        <span className="sr-only">(missing reference)</span>
      </span>
    </Tooltip>
  );
}
