import { inSentence } from "../../lib/format";
import { createContext, useContext, type ComponentPropsWithRef, type ReactNode } from "react";
import { CheckSquareIcon, DownloadIcon, PlusIcon, TrashIcon, UploadIcon, XIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import { Bar, Button, focusRing, Input, MenuButton } from "../atoms";

/**
 * The toolbar over a list (Figma "Toolbar"), as composable parts on a Bar.
 * The screen decides which parts to
 * render (selection mode, whether records can be created, whether bulk status
 * updates apply) instead of passing flags; each part takes only its own
 * value and handler.
 *
 *   <Toolbar.Root title="Articles">
 *     <Toolbar.Title />
 *     <Toolbar.BrowseActions
 *       search={…} onSearch={…} onSelect={…} onExport={…}
 *       onImport={…}                      // omitted: no Import
 *       create={{ label: "Article", onClick: … }}
 *     >
 *       <RecordViewOptions … />          // Filter & sort, after Search
 *     </Toolbar.BrowseActions>
 *   </Toolbar.Root>
 *
 * Browse mode always uses `BrowseActions`, so every list has the same order
 * (Search, Filter & sort, Select, Import, Export view, New …). Selection
 * mode composes `SelectionTitle` and the bulk parts inside `Actions`.
 *
 * Every control is an ordinary Tab stop, Search first: a text field inside a
 * roving toolbar fights the caret keys, and the primary "New …" action must
 * be reachable with Tab.
 */
const TitleContext = createContext<string>("");

/**
 * In a toolbar of kind "assets" (a list that shares its row with a details
 * pane: Assets, People), Select and Filter & sort show as icons when the row
 * is narrower than 36rem; their accessible names stay.
 */
export const compactLabelClass = "@max-xl/toolbar:sr-only";

type RootProps = ComponentPropsWithRef<typeof Bar> & {
  children: ReactNode;
  /** "records" spans the page; "assets" shares its row with a details pane and compacts when narrow. */
  kind?: "records" | "assets";
  title: string;
};

/**
 * The header row: always one 40px bar. At the minimum width (1024px) the
 * search field gives up width before anything wraps. Ordinary DOM props,
 * `render` and the ref reach the `<header>`.
 */
export function Root({ children, className, kind = "records", title, ...props }: RootProps) {
  return (
    <TitleContext.Provider value={title}>
      <Bar className={cn(kind === "assets" && "@container/toolbar", className)} render={<header />} {...props}>
        {children}
      </Bar>
    </TitleContext.Provider>
  );
}

/** The collection heading (normal mode). */
export function Title({ className, children, ...props }: ComponentPropsWithRef<"h1">) {
  const title = useContext(TitleContext);
  return <h1 {...props} className={cn("m-0 min-w-0 truncate text-title font-semibold text-cms-text", className)}>{children ?? title}</h1>;
}

/** Selection mode keeps the page heading and adds a live "N selected" count. */
export function SelectionTitle({ count, className, ...props }: ComponentPropsWithRef<"div"> & { count: number }) {
  const title = useContext(TitleContext);
  return (
    <div {...props} className={cn("flex min-w-0 items-baseline gap-2", className)}>
      <h1 className="m-0 truncate text-title font-semibold text-cms-text">{title}</h1>
      <span className="text-ui text-cms-muted" role="status">
        {count > 0 ? `${count} selected` : "Select items"}
      </span>
    </div>
  );
}

/** The right-aligned group of controls; each one is its own Tab stop. */
export function Actions({ className, ...props }: ComponentPropsWithRef<"div">) {
  const title = useContext(TitleContext);
  return <div aria-label={`${title} actions`} className={cn("flex min-w-0 flex-1 items-center justify-end gap-1.5", className)} role="group" {...props} />;
}

type SearchProps = Omit<ComponentPropsWithRef<"input">, "onChange" | "value" | "type"> & { onChange: (value: string) => void; value: string };

/**
 * The collection search: the shared `Input` as `type="search"`. `className`
 * sizes the field; other DOM props and the ref reach the `<input>` itself
 * (e.g. to focus it).
 */
export function Search({ className, onChange, placeholder, value, ...inputProps }: SearchProps) {
  const title = useContext(TitleContext);
  return (
    <Input
      aria-label={inputProps["aria-label"] ?? "Search records"}
      frameClassName={cn("w-55 min-w-36 shrink", className)}
      onValueChange={(next) => onChange(next)}
      placeholder={placeholder ?? `Search ${inSentence(title)}…`}
      render={<input {...inputProps} />}
      type="search"
      value={value}
    />
  );
}

type ActionProps = Omit<ComponentPropsWithRef<typeof Button>, "children">;

/** `data-toolbar-action` names each part, so the screen can return focus to it after a mode switch. */
export function StartSelection(props: ActionProps) {
  return (
    <Button data-toolbar-action="select" {...props}>
      <CheckSquareIcon aria-hidden="true" size={13} />
      <span className={compactLabelClass}>Select</span>
    </Button>
  );
}

export function CancelSelection(props: ActionProps) {
  return (
    <Button data-toolbar-action="cancel-selection" {...props}>
      <XIcon aria-hidden="true" size={13} />
      Cancel
    </Button>
  );
}

/**
 * Selection mode hides the search box; an active query still filters what
 * can be selected, so it stays visible as a chip that clears it.
 */
export function SearchChip({ onClear, query }: { onClear: () => void; query: string }) {
  if (!query.trim()) return null;
  return (
    <span className="inline-flex h-control-sm max-w-55 min-w-0 items-center gap-1 rounded-cms border border-cms-line-strong bg-cms-surface pl-2 text-ui text-cms-muted" data-search-chip="">
      <span className="min-w-0 truncate">
        Search: <span className="text-cms-text">{query}</span>
      </span>
      <button aria-label={`Clear search “${query}”`} className={cn("grid size-6.5 shrink-0 place-items-center rounded-cms-sm text-cms-subtle hover:text-cms-text", focusRing)} onClick={onClear} type="button">
        <XIcon aria-hidden="true" size={12} />
      </button>
    </span>
  );
}

/** Export the records currently in view (search and filters applied). */
export function ExportView(props: ActionProps) {
  return (
    <Button {...props}>
      <DownloadIcon aria-hidden="true" size={13} />
      Export view
    </Button>
  );
}

export function ExportSelected(props: ActionProps) {
  return (
    <Button {...props}>
      <DownloadIcon aria-hidden="true" size={13} />
      Export
    </Button>
  );
}

export function DeleteSelected(props: ActionProps) {
  return (
    <Button variant="danger-subtle" {...props}>
      <TrashIcon aria-hidden="true" size={13} />
      Delete
    </Button>
  );
}

/** The bulk "Update items" status menu; each option carries its own enabled state. */
export function UpdateItems(props: Omit<ComponentPropsWithRef<typeof MenuButton>, "label"> & { label?: string }) {
  return <MenuButton data-toolbar-action="update-items" label="Update items" {...props} />;
}

/** A divider before Cancel. */
export function Separator({ className, ...props }: ComponentPropsWithRef<"span">) {
  return <span aria-hidden="true" {...props} className={cn("h-4 w-px shrink-0 bg-cms-line-strong", className)} />;
}

/**
 * Browse mode's controls in their one order: Search, then `children` (Filter
 * & sort), Select, Import, Export view and New …. Import and New appear only
 * when their handlers are given, each on its own: an area can import without
 * creating (page settings) or create without importing.
 */
export function BrowseActions({
  children,
  create,
  onBackup,
  onExport,
  onImport,
  onSearch,
  onSelect,
  search,
  searchPlaceholder
}: {
  children?: ReactNode;
  create?: { label: string; onClick: () => void } | null;
  onBackup?: () => void;
  onExport?: () => void;
  onImport?: (() => void) | null;
  onSearch: (value: string) => void;
  onSelect?: () => void;
  search: string;
  /** Defaults to "Search <title>…"; Forms says "Search submissions…" whichever form is open. */
  searchPlaceholder?: string;
}) {
  return (
    <Actions>
      <Search onChange={onSearch} placeholder={searchPlaceholder} value={search} />
      {children}
      {onSelect ? <StartSelection onClick={onSelect} /> : null}
      {onImport ? <Import onClick={onImport} /> : null}
      {onExport && onBackup ? (
        <MenuButton label="Export view" options={[
          { label: "Spreadsheet CSV", onSelect: onExport },
          { label: "Download backup…", onSelect: onBackup }
        ]} />
      ) : onExport ? <ExportView onClick={onExport} /> : null}
      {create ? <Create label={create.label} onClick={create.onClick} /> : null}
    </Actions>
  );
}

export function Import(props: ActionProps) {
  return (
    <Button data-toolbar-action="import" {...props}>
      <UploadIcon aria-hidden="true" size={13} />
      Import
    </Button>
  );
}

/** The primary "New …" action; `label` is the singular noun ("Article"). */
export function Create({ label, ...props }: ActionProps & { label: string }) {
  return (
    <Button data-toolbar-action="create" variant="primary" {...props}>
      <PlusIcon aria-hidden="true" size={13} />
      New {label}
    </Button>
  );
}
