import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { CircleAlert, GripVertical, Plus, X } from "lucide-react";
import { cn } from "../../lib/class-names";
import { BareIconButton } from "./bare-icon-button";
import { Button } from "./button";

/**
 * `fit` columns hug their header and values (checkboxes, numbers,
 * thumbnails); `fill` columns share what is left and truncate.
 */
export type ListColumn = { key: string; label: string; width: "fit" | "fill" };

type ListFieldProps = {
  children: ReactNode;
  columns: readonly ListColumn[];
  /** Names the table, e.g. the field label. */
  label: string;
  /** Rows have a drag handle and a remove button (off for read-only lists). */
  actions: boolean;
  /** A header row naming the columns. Without one it is a grouped list. */
  header?: boolean;
  /** `connection`: a list of references to another collection (purple). */
  tone?: "default" | "connection";
  /** The footer: Add and the count. Read-only lists have none. */
  footer?: ReactNode;
  /** The element holding the rows, for `useSortable`. */
  rowsRef?: Ref<HTMLDivElement>;
};

/**
 * A list field (Figma ListField): a mini collection inside a record, as a
 * table. Each item is a `ListFieldRow`; the footer has Add and the count.
 * Columns line up through CSS subgrid, so a `fit` column is as wide as its
 * widest value or header.
 */
export function ListField({ actions, children, columns, footer, header = true, label, rowsRef, tone = "default" }: ListFieldProps) {
  const tracks = columns.map((column) => column.width === "fit" ? "minmax(4.5rem,auto)" : "minmax(0,1fr)");
  return (
    // The footer sits outside the table: a table owns only rows.
    <div
      className={cn(
        "min-w-0 overflow-hidden rounded-cms border",
        tone === "connection" ? "border-cms-connection-line bg-cms-connection-surface" : "border-cms-line-strong bg-cms-surface"
      )}
      data-list-field=""
    >
      <div
        aria-label={label}
        className="grid min-w-0"
        role="table"
        // The handle and remove columns are 32px: 4px of row inset and a 28px button.
        style={{ gridTemplateColumns: (actions ? ["2rem", ...tracks, "2rem"] : tracks).join(" ") }}
      >
        {header ? (
          <div className={cn("col-span-full grid grid-cols-subgrid border-b py-0.5", !actions && rowInset, tone === "connection" ? "border-cms-connection-line" : "border-cms-line bg-cms-bg")} role="row">
            {actions ? <div role="columnheader"><span className="sr-only">Reorder</span></div> : null}
            {columns.map((column) => (
              <div className="flex h-8 min-w-0 items-center px-2 text-ui font-medium text-cms-muted" key={column.key} role="columnheader">
                <span className="truncate">{column.label}</span>
              </div>
            ))}
            {actions ? <div role="columnheader"><span className="sr-only">Remove</span></div> : null}
          </div>
        ) : null}
        <div className={cn("col-span-full grid grid-cols-subgrid", !footer && "[&>[role=row]:last-child]:border-b-0")} ref={rowsRef} role="rowgroup">
          {children}
        </div>
      </div>
      {footer}
    </div>
  );
}

type ListFieldRowProps = {
  children: ReactNode;
  /** The drag handle's props from `useSortable`; omit for read-only rows. */
  handleProps?: ButtonHTMLAttributes<HTMLButtonElement>;
  /** Remove button; omit for read-only rows. */
  onRemove?: () => void;
  removeLabel?: string;
  removeRef?: Ref<HTMLButtonElement>;
  removeDisabled?: boolean;
  /** This row is being dragged. */
  dragging?: boolean;
  /** Draws the accent line where the dragged row will land. */
  dropTarget?: "before" | "after";
  tone?: "default" | "connection";
};

// Rows are subgrids, so horizontal padding on a row would eat into its edge
// columns. The inset lives in the edge cells instead: the handle and remove
// columns include it, and without them the first and last cells widen.
const rowInset = "[&>[role=cell]:first-child]:pl-3 [&>[role=cell]:last-child]:pr-3 [&>[role=columnheader]:first-child]:pl-3 [&>[role=columnheader]:last-child]:pr-3";

/** One item of a list field: handle, cells, remove. */
export function ListFieldRow({ children, dragging, dropTarget, handleProps, onRemove, removeDisabled, removeLabel, removeRef, tone = "default" }: ListFieldRowProps) {
  const connection = tone === "connection";
  return (
    <div
      className={cn(
        "col-span-full grid grid-cols-subgrid items-center border-b py-0.5 transition-colors",
        !handleProps && !onRemove && rowInset,
        connection ? "border-cms-connection-line hover:bg-cms-connection-hover" : "border-cms-line hover:bg-cms-raised",
        dragging && cn("relative z-1 rounded-cms border shadow-cms-popup", connection ? "border-cms-connection-line bg-cms-connection-surface hover:bg-cms-connection-surface" : "border-cms-line-strong bg-cms-elevated hover:bg-cms-elevated"),
        dropTarget === "before" && (connection ? "shadow-[inset_0_2px_0_var(--color-cms-connection)]" : "shadow-[inset_0_2px_0_var(--color-cms-accent)]"),
        dropTarget === "after" && (connection ? "shadow-[inset_0_-2px_0_var(--color-cms-connection)]" : "shadow-[inset_0_-2px_0_var(--color-cms-accent)]")
      )}
      data-sort-row=""
      role="row"
    >
      {handleProps ? (
        <div className="flex justify-end" role="cell">
          <BareIconButton {...handleProps} className="touch-none text-cms-muted">
            <GripVertical aria-hidden="true" size={13} />
          </BareIconButton>
        </div>
      ) : null}
      {children}
      {onRemove ? (
        <div className="flex justify-start" role="cell">
          <BareIconButton aria-label={removeLabel} className="text-cms-muted hover:text-cms-danger" disabled={removeDisabled} onClick={onRemove} ref={removeRef}>
            <X aria-hidden="true" size={13} />
          </BareIconButton>
        </div>
      ) : null}
    </div>
  );
}

type ListFieldCellProps = {
  children: ReactNode;
  className?: string;
  /** The cell's value is edited in place: the input ring shows while it has focus. */
  editable?: boolean;
  /** Danger ring and an alert icon, with what to fix for screen readers. */
  invalid?: string;
  /** The cell's control fills it edge to edge (a button), so the cell adds no padding. */
  flush?: boolean;
  /** Columns this cell spans, e.g. a message across a row. */
  span?: number;
};

const cellFrame = "rounded-cms border border-transparent outline-hidden";
const cellFocus = "has-focus-visible:border-cms-accent has-focus-visible:bg-cms-surface has-focus-visible:shadow-cms-well has-focus-visible:outline-3 has-focus-visible:outline-solid has-focus-visible:outline-cms-accent/20";
const cellInvalid = "border-cms-danger bg-cms-surface shadow-cms-well outline-3 outline-solid outline-cms-danger/25";

/** One value in a row (Figma ListField / Cell). */
export function ListFieldCell({ children, className, editable, flush, invalid, span }: ListFieldCellProps) {
  return (
    <div
      className={cn("flex h-8 min-w-0 items-center gap-1.5 text-field text-cms-text", !flush && "px-2", (editable || invalid) && cellFrame, editable && cellFocus, invalid && cellInvalid, className)}
      role="cell"
      style={span ? { gridColumn: `span ${span} / span ${span}` } : undefined}
    >
      {children}
      {invalid ? (
        <span className="mr-2 inline-flex shrink-0 text-cms-danger" title={invalid}>
          <CircleAlert aria-hidden="true" size={12} />
          <span className="sr-only">{invalid}</span>
        </span>
      ) : null}
    </div>
  );
}

/** The row an empty list shows. */
export function ListFieldEmpty({ children = "Nothing added yet.", tone = "default" }: { children?: ReactNode; tone?: "default" | "connection" }) {
  return (
    <div className={cn("col-span-full flex h-10.25 items-center border-b px-3 text-ui text-cms-subtle", tone === "connection" ? "border-cms-connection-line" : "border-cms-line")} role="row">
      <span role="cell">{children}</span>
    </div>
  );
}

type ListFieldFooterProps = {
  /** A control of its own in place of the Add button, e.g. a menu that picks what to add. */
  add?: ReactNode;
  addLabel?: string;
  /** Add is off while uploading or at the maximum. */
  addDisabled?: boolean;
  addRef?: Ref<HTMLButtonElement>;
  count: number;
  maxItems?: number;
  onAdd?: () => void;
  /** Spelled out for screen readers; starts with the visible label, e.g. "Add item to Results". */
  addAriaLabel?: string;
};

/** Add, and how many items there are against the maximum. */
export function ListFieldFooter({ add, addAriaLabel, addDisabled, addLabel = "Add item", addRef, count, maxItems, onAdd }: ListFieldFooterProps) {
  const full = maxItems !== undefined && count >= maxItems;
  return (
    <div className="flex items-center gap-2 py-1.5 pl-1 pr-3">
      {add ?? (
        <Button aria-label={addAriaLabel} disabled={addDisabled || full} onClick={onAdd} ref={addRef} variant="ghost">
          <Plus aria-hidden="true" size={13} /> {addLabel}
        </Button>
      )}
      <span className="ml-auto text-ui tabular-nums text-cms-subtle">
        {maxItems === undefined ? `${count} ${count === 1 ? "item" : "items"}` : `${count} of ${maxItems}`}
        {/* One of one needs no warning: it is a single object. */}
        {full && maxItems > 1 ? " · maximum reached" : null}
      </span>
    </div>
  );
}
