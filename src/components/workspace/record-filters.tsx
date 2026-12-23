import { useId, useState, type ReactNode } from "react";
import { Popover } from "@base-ui/react/popover";
import { Tabs } from "@base-ui/react/tabs";
import { ArrowsDownUpIcon, CheckIcon, FunnelIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import type { PublishStatus } from "../../cms/types";
import type { RecordSort, RecordStatusFilter } from "../../lib/record-query";
import { Button, focusRing, PopoverHeader, PopoverPopup, StatusGlyph, statusDescriptions, statusLabels } from "../atoms";
import { compactLabelClass } from "./toolbar";

const filterStatuses: PublishStatus[] = ["published", "draft", "queued_to_publish", "not_published"];

/** The view a collection opens with; anything else counts as an applied filter or sort. */
export const DEFAULT_RECORD_SORT: RecordSort = "modified-desc";

export type ViewOption<T extends string> = { label: string; value: T; icon?: ReactNode; description?: string };

// Each status says what it means for the live site, in the shared vocabulary
// the table and editor use; the glyphs match the table's badges.
const statusOptions: Array<ViewOption<RecordStatusFilter>> = [
  { label: "All statuses", value: "all" },
  ...filterStatuses.map((status) => ({
    label: statusLabels[status],
    value: status,
    icon: <StatusGlyph status={status} />,
    description: `${statusDescriptions[status]}.`
  }))
];

const sortOptions: Array<ViewOption<RecordSort>> = [
  { label: "Recently modified", value: "modified-desc" },
  { label: "Name A–Z", value: "name-asc" },
  { label: "Name Z–A", value: "name-desc" },
  { label: "Newest created", value: "created-desc" }
];

type ViewTab = "filter" | "sort";

const segmentTabClass = cn(
  "flex h-6 pointer-coarse:min-h-10 items-center justify-center rounded-cms-sm px-2 text-ui text-cms-muted transition-colors hover:text-cms-text data-active:bg-cms-raised data-active:text-cms-text",
  focusRing
);

/** One radio list (status filter or sort order) inside the view options popover. */
function OptionList<T extends string>({ label, name, onChange, options, value }: { label: string; name: string; onChange: (value: T) => void; options: Array<ViewOption<T>>; value: T }) {
  return (
    <div aria-label={label} className="grid gap-0.5 p-1" role="radiogroup">
      {options.map((option) => (
        <label className="min-w-0 cursor-default" key={option.value}>
          <input checked={value === option.value} className="peer sr-only" name={name} onChange={() => onChange(option.value)} type="radio" value={option.value} />
          <span
            className={cn(
              "flex gap-2 rounded-cms-sm px-2 text-field text-cms-text hover:bg-cms-raised peer-checked:bg-cms-raised",
              "peer-focus-visible:outline-2 peer-focus-visible:-outline-offset-2 peer-focus-visible:outline-solid peer-focus-visible:outline-cms-accent",
              option.description ? "items-start py-2" : "items-center py-1.5"
            )}
          >
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="inline-flex min-w-0 items-center gap-1.5">
                {option.icon}
                <span className="truncate">{option.label}</span>
              </span>
              {option.description ? <span className="text-ui text-cms-subtle">{option.description}</span> : null}
            </span>
            <CheckIcon aria-hidden="true" className={cn("shrink-0 text-cms-accent", value === option.value ? "visible" : "invisible", option.description && "mt-0.5")} size={13} />
          </span>
        </label>
      ))}
    </div>
  );
}

type Choice<T extends string> = {
  /** Names the radio group ("Status", "Show"). */
  label: string;
  options: Array<ViewOption<T>>;
  value: T;
  /** The value the view opens with; anything else counts as applied. */
  defaultValue: T;
  onChange: (value: T) => void;
};

/**
 * Filter & sort in one toolbar button. The popover has a Filter / Sort switch
 * at the top (a view with nothing to filter gets Sort alone) and Reset beside
 * it. The trigger counts what is applied, so a filtered view is never
 * mistaken for the whole list.
 */
export function ViewOptions<TFilter extends string, TSort extends string>({ filter, sort }: { filter?: Choice<TFilter>; sort: Choice<TSort> }) {
  const id = useId();
  const [tab, setTab] = useState<ViewTab>("filter");
  const activeTab: ViewTab = filter ? tab : "sort";
  const applied = (filter && filter.value !== filter.defaultValue ? 1 : 0) + (sort.value !== sort.defaultValue ? 1 : 0);
  const label = filter ? "Filter & sort" : "Sort";
  const reset = () => {
    filter?.onChange(filter.defaultValue);
    sort.onChange(sort.defaultValue);
  };

  const sortList = <OptionList<TSort> label="Sort by" name={`${id}-sort`} onChange={sort.onChange} options={sort.options} value={sort.value} />;

  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label={applied ? `${label}, ${applied} applied` : label}
        data-toolbar-action="view-options"
        render={<Button count={applied} />}
      >
        {filter ? <FunnelIcon aria-hidden="true" size={13} /> : <ArrowsDownUpIcon aria-hidden="true" size={13} />}
        <span className={compactLabelClass}>{label}</span>
      </Popover.Trigger>
      <PopoverPopup collisionPadding={8}>
        <Popover.Title className="sr-only">{label}</Popover.Title>
        {filter ? (
          <Tabs.Root onValueChange={(value) => setTab(value as ViewTab)} value={activeTab}>
            <PopoverHeader
              end={<Button disabled={!applied} onClick={reset} title="Reset filter and sort" variant="ghost">Reset</Button>}
              start={
                <Tabs.List aria-label="Filter or sort" className="grid flex-1 grid-cols-2 gap-0.5 rounded-cms border border-cms-line-strong bg-cms-bg p-0.5">
                  <Tabs.Tab className={segmentTabClass} value="filter">Filter</Tabs.Tab>
                  <Tabs.Tab className={segmentTabClass} value="sort">Sort</Tabs.Tab>
                </Tabs.List>
              }
            />
            <Tabs.Panel className="outline-none" value="filter">
              <OptionList<TFilter> label={filter.label} name={`${id}-filter`} onChange={filter.onChange} options={filter.options} value={filter.value} />
            </Tabs.Panel>
            <Tabs.Panel className="outline-none" value="sort">{sortList}</Tabs.Panel>
          </Tabs.Root>
        ) : (
          <>
            <PopoverHeader
              end={<Button disabled={!applied} onClick={reset} title="Reset sort" variant="ghost">Reset</Button>}
              start={<span className="font-medium text-cms-text">Sort by</span>}
            />
            {sortList}
          </>
        )}
      </PopoverPopup>
    </Popover.Root>
  );
}

type RecordViewOptionsProps = {
  publishable: boolean;
  status: RecordStatusFilter;
  sort: RecordSort;
  onStatusChange: (status: RecordStatusFilter) => void;
  onSortChange: (sort: RecordSort) => void;
};

/** A collection's Filter & sort: status (when it publishes) and sort order. */
export function RecordViewOptions({ publishable, status, sort, onStatusChange, onSortChange }: RecordViewOptionsProps) {
  return (
    <ViewOptions<RecordStatusFilter, RecordSort>
      filter={publishable ? { label: "Status", options: statusOptions, value: status, defaultValue: "all", onChange: onStatusChange } : undefined}
      sort={{ label: "Sort by", options: sortOptions, value: sort, defaultValue: DEFAULT_RECORD_SORT, onChange: onSortChange }}
    />
  );
}

/** Announces how many items the current search and filter leave (the footer shows the same count). */
export function RecordResultCount({ className, count, noun = "record", nouns = `${noun}s`, total }: { className?: string; count: number; noun?: string; nouns?: string; total: number }) {
  return (
    <span aria-atomic="true" aria-live="polite" className={cn("text-ui tabular-nums text-cms-muted", className)} role="status">
      {count === total ? `${total} ${total === 1 ? noun : nouns}` : `${count} of ${total} ${nouns}`}
    </span>
  );
}
