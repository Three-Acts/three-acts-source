import { useMemo, useRef, useState, type Ref } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { CaretUpDownIcon, DatabaseIcon, FileIcon, HouseIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import { frameInputClass, InputFrame, inputVariants, popupClass, ScrollArea, statusGlyphs, statusLabels } from "../atoms";
import type { PreviewChoice } from "./preview-document";
import { filterPreviewPages, indexPreviewPages, PAGE_HEADING, PAGE_ROW, PAGE_VIEWPORT } from "./preview-page-list";

function PageLabel({ item }: { item: PreviewChoice }) {
  const { label, kind, publishStatus } = item;
  const cms = kind === "cms";
  const Kind = cms ? DatabaseIcon : item.path === "/" ? HouseIcon : FileIcon;
  const Status = publishStatus && statusGlyphs[publishStatus];
  const statusLabel = publishStatus && statusLabels[publishStatus];
  const tone = publishStatus === "draft" ? "text-cms-draft" : publishStatus === "queued_to_publish" ? "text-cms-pending" : "text-cms-text";
  const color = cms ? "text-cms-connection" : tone;
  return (
    <>
      <Kind aria-label={cms ? "CMS item" : "Page"} className={cn("shrink-0", color)} role="img" size={14} />
      <span className={cn("min-w-0 flex-1 truncate", color)} title={label}>{label}</span>
      {item.position && <span className="shrink-0 text-micro text-cms-muted">{item.position}</span>}
      {Status && (
        <span aria-label={statusLabel} className={cn("inline-flex shrink-0 self-center", tone)} role="img" title={statusLabel}>
          <Status aria-hidden="true" size={14} />
        </span>
      )}
    </>
  );
}

const empty: PreviewChoice[] = [];
const overscan = 6;
type PickerProps = {
  items?: PreviewChoice[];
  value: string;
  failed: boolean;
  loading: boolean;
  triggerRef: Ref<HTMLButtonElement>;
  onChange: (path: string) => void;
};

export function PreviewPagePicker({ items = empty, value, failed, loading, triggerRef, onChange }: PickerProps) {
  const [query, setQuery] = useState("");
  const [scrollTop, setScrollTop] = useState(0);
  const viewport = useRef<HTMLDivElement>(null);
  const index = useMemo(() => indexPreviewPages(items), [items]);
  const all = useMemo(() => filterPreviewPages(index, ""), [index]);
  const list = useMemo(() => query ? filterPreviewPages(index, query) : all, [all, index, query]);
  const byPath = useMemo(() => new Map(items.map(item => [item.path, item])), [items]);
  const selected = byPath.get(value);
  const virtualized = items.length > 120;

  function search(text: string) {
    setQuery(text);
    setScrollTop(0);
    if (viewport.current) viewport.current.scrollTop = 0;
  }

  function reveal(index: number) {
    const el = viewport.current;
    const offset = list.offsets[index];
    if (!el || offset === undefined) return;
    if (offset < el.scrollTop + PAGE_HEADING) el.scrollTop = offset - PAGE_HEADING;
    else if (offset + PAGE_ROW > el.scrollTop + el.clientHeight) el.scrollTop = offset + PAGE_ROW - el.clientHeight;
    if (virtualized) setScrollTop(el.scrollTop);
  }

  return (
    <Combobox.Root
      autoHighlight
      disabled={!items.length}
      filteredItems={list.paths}
      inputValue={query}
      items={all.paths}
      itemToStringLabel={path => byPath.get(path)?.label ?? ""}
      onInputValueChange={search}
      onItemHighlighted={(_, details) => { if (details.reason === "keyboard") reveal(details.index); }}
      onOpenChange={open => { if (open) search(""); }}
      onValueChange={path => { if (path && path !== value) onChange(path); }}
      value={selected?.path ?? null}
      virtualized={virtualized}
    >
      <Combobox.Trigger
        ref={triggerRef}
        aria-label="Preview page"
        className={cn(inputVariants(), "flex h-control-sm min-h-control-sm min-w-0 flex-1 items-center gap-1.5 py-0 text-left")}
      >
        {selected && loading && <span className="text-cms-muted">Loading</span>}
        {selected ? <PageLabel item={selected} /> : (
          <span className="flex-1 text-cms-subtle">{failed ? "Page unavailable" : "Loading pages…"}</span>
        )}
        <CaretUpDownIcon aria-hidden="true" className="shrink-0 text-cms-subtle" size={13} />
      </Combobox.Trigger>
      <Combobox.Portal>
        <Combobox.Positioner align="center" className="z-60 outline-none" sideOffset={4}>
          <Combobox.Popup aria-label="Choose a preview page" className={cn(popupClass, "w-80 max-w-(--available-width) overflow-hidden text-ui")}>
            <div className="p-2 pb-1">
              <InputFrame className="bg-cms-bg">
                <MagnifyingGlassIcon aria-hidden="true" className="shrink-0 text-cms-subtle" size={13} />
                <Combobox.Input aria-label="Search pages and collections" className={frameInputClass} placeholder="Search pages and collections" />
                {query && (
                  <Combobox.Clear aria-label="Clear search" className="grid size-5 place-items-center rounded-cms-sm text-cms-muted hover:bg-cms-raised hover:text-cms-text">
                    <XIcon aria-hidden="true" size={12} />
                  </Combobox.Clear>
                )}
              </InputFrame>
            </div>
            <Combobox.Empty className="px-3 py-5 text-center text-cms-subtle empty:hidden">No matching pages</Combobox.Empty>
            <Combobox.List aria-label="Preview pages">
              {/* Keep sticky titles inside the viewport's stacking context, below the scrollbar. */}
              <ScrollArea
                className="max-h-[calc(var(--available-height)-3rem)]"
                viewportClassName="isolate pr-3"
                style={{ height: Math.min(PAGE_VIEWPORT, list.height) }}
                viewportProps={{ ref: viewport, onScroll: virtualized ? event => setScrollTop(event.currentTarget.scrollTop) : undefined }}
              >
                {list.groups.map(group => {
                  const offset = scrollTop - group.top - PAGE_HEADING;
                  const first = virtualized ? Math.max(0, Math.floor(offset / PAGE_ROW) - overscan) : 0;
                  const end = virtualized ? Math.max(0, Math.ceil((offset + PAGE_VIEWPORT) / PAGE_ROW) + overscan) : group.entries.length;
                  return (
                    <Combobox.Group className="relative" key={group.key} style={{ height: group.height }}>
                      <Combobox.GroupLabel
                        className={cn("sticky top-0 z-10 flex items-center truncate bg-cms-surface pl-3 font-semibold text-cms-text", group.start > 0 && "border-t border-cms-line-strong")}
                        style={{ height: PAGE_HEADING }}
                      >
                        {group.label}
                      </Combobox.GroupLabel>
                      {first < group.entries.length && end > first && (
                        <div className="pl-1" style={{ paddingTop: first * PAGE_ROW }}>
                          {group.entries.slice(first, end).map(({ item }, i) => (
                            <Combobox.Item
                              aria-posinset={first + i + 1}
                              aria-setsize={group.entries.length}
                              className="flex cursor-default items-center gap-1.5 rounded-cms-sm px-2 outline-none data-selected:bg-cms-raised data-highlighted:bg-cms-elevated"
                              index={group.start + first + i}
                              key={item.path}
                              style={{ height: PAGE_ROW }}
                              value={item.path}
                            >
                              <PageLabel item={item} />
                            </Combobox.Item>
                          ))}
                        </div>
                      )}
                    </Combobox.Group>
                  );
                })}
              </ScrollArea>
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
