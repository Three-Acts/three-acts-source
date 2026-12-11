import { Check, ChevronsUpDown } from "lucide-react";
import { Fragment, useRef, type ReactNode } from "react";
import { Select as BaseSelect } from "@base-ui/react/select";
import { cn } from "../../lib/class-names";
import { inputVariants, popupClass } from "./styles";

export type SelectOption = {
  label: string;
  value: string;
  /** Keep option identity registered while excluding it from visible choices. */
  hidden?: boolean;
  icon?: ReactNode;
  /** Optional right-aligned content, shown in both the trigger and open row. */
  trailing?: ReactNode;
  /** One line under the label in the open list, e.g. what a status means. Not shown in the trigger. */
  description?: string;
  /** The empty choice standing in for a value ("Choose a format…"): muted in the trigger, like a placeholder. */
  placeholder?: boolean;
  /** Heading for a run of options (e.g. the collection an item belongs to). Consecutive options sharing it form one group. */
  group?: string;
};

type SelectProps = {
  /** Accessible name when no surrounding `FormField` label names the trigger. */
  ariaLabel?: string;
  autoFocus?: boolean;
  /**
   * Borderless trigger for use inside `inputFrameClass` beside adornments
   * (the link control): the frame draws the border, fill and focus ring.
   */
  bare?: boolean;
  className?: string;
  disabled?: boolean;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  /** Optional contextual header inside the popup, above the options. */
  popupHeader?: ReactNode;
  /** What the trigger shows for the chosen option, when it differs from the list (e.g. "Show Item 2 of 40"). */
  renderValue?: (option: SelectOption) => ReactNode;
  /** `md` (32px), the frames' select height in forms; `sm` (28px) sits beside buttons (a pager). */
  size?: "sm" | "md";
  value: string;
};

/** Escape, or Enter/Space on an option (a click with `detail === 0`, i.e. not from a pointer). */
function isKeyboardClose(event: Event | undefined) {
  return event instanceof KeyboardEvent || (event instanceof MouseEvent && event.detail === 0);
}

/** Consecutive options that share a `group` heading, in their original order. */
function groupRuns(options: SelectOption[]) {
  const runs: Array<{ group?: string; items: Array<{ option: SelectOption; index: number }> }> = [];
  options.forEach((option, index) => {
    const last = runs.at(-1);
    if (last && last.group === option.group) last.items.push({ option, index });
    else runs.push({ group: option.group, items: [{ option, index }] });
  });
  return runs;
}

// Base UI Select associates itself with a surrounding Field label automatically.
export function Select({ ariaLabel, autoFocus, bare, className, disabled, onValueChange, options, popupHeader, renderValue, size = "md", value }: SelectProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const actionsRef = useRef<BaseSelect.Root.Actions>(null);
  const described = options.some((option) => option.description);

  return (
    <BaseSelect.Root
      disabled={disabled}
      items={options}
      actionsRef={actionsRef}
      onOpenChange={(open, details) => {
        // Base UI returns focus to the trigger only once the 150ms exit
        // transition ends, and its focus trap holds focus in the fading popup
        // until then. Someone who chooses with Enter (or presses Escape) and
        // Tabs straight on would Tab from the popup and land on <body>. So a
        // keyboard close skips the exit transition: the popup unmounts in the
        // same commit and focus is back on the trigger before the next key.
        // Pointer closes keep their motion.
        if (!open && isKeyboardClose(details.event)) {
          actionsRef.current?.unmount();
          queueMicrotask(() => triggerRef.current?.focus({ preventScroll: true }));
        }
      }}
      onValueChange={(next) => {
        // Reordering related fields can unmount the old selected option.
        // Base UI reports null while reconciling that option list; it is not
        // an editor clearing the field. Our explicit empty option uses "".
        if (typeof next === "string") onValueChange(next);
      }}
      value={value}
    >
      <BaseSelect.Trigger
        aria-label={ariaLabel}
        autoFocus={autoFocus}
        className={cn(
          inputVariants(),
          "flex items-center justify-between gap-2 text-left",
          size === "sm" ? "h-control-sm min-h-control-sm py-0" : "h-control",
          bare && "h-auto min-h-6.5 w-auto min-w-0 flex-1 self-stretch rounded-none border-0 bg-transparent shadow-none focus-visible:outline-none data-invalid:outline-none aria-invalid:outline-none",
          className
        )}
        data-frame-focus={bare ? "" : undefined}
        ref={triggerRef}
      >
        <BaseSelect.Value className="min-w-0 flex-1">
          {(selected: string) => {
            const match = options.find((option) => option.value === selected);

            if (match && renderValue) return <span className="block min-w-0 truncate">{renderValue(match)}</span>;
            if (match) {
              return <span className="flex min-w-0 items-center gap-1.5">{match.icon}<span className={cn("min-w-0 flex-1 truncate", match.placeholder && "text-cms-subtle")}>{match.label}</span>{match.trailing}</span>;
            }

            // A value the option list doesn't know about (e.g. imported data)
            // still needs to be visible, rather than rendering an empty trigger.
            return selected ? <span className="text-cms-subtle">{selected}</span> : "";
          }}
        </BaseSelect.Value>
        <BaseSelect.Icon className="shrink-0 text-cms-subtle">
          <ChevronsUpDown size={13} />
        </BaseSelect.Icon>
      </BaseSelect.Trigger>
      <BaseSelect.Portal>
        <BaseSelect.Positioner className="z-60 outline-none" sideOffset={4}>
          <BaseSelect.Popup
            className={cn(
              popupClass,
              "max-h-(--available-height) min-w-(--anchor-width) overflow-auto p-1 text-field",
              // Described options need room for their second line.
              described && "w-max max-w-[min(22rem,calc(100vw-2rem))]"
            )}
          >
            {popupHeader ? <div className="sticky top-0 z-1 border-b border-cms-line bg-cms-surface px-2 py-1.5">{popupHeader}</div> : null}
            {groupRuns(options).map((run) => {
              const items = run.items.map(({ option, index }) => (
                <BaseSelect.Item
                  className={cn(
                    "flex cursor-default justify-between gap-2 rounded-cms-sm px-2 outline-none data-highlighted:bg-cms-raised",
                    option.description ? "items-start py-2" : "items-center py-1.5"
                  )}
                  // Index-qualified: callers can't always guarantee unique, non-empty
                  // values (an ignore sentinel, a blank header), so `value` alone
                  // can't be trusted as a React key.
                  key={`${index}-${option.value}`}
                  disabled={option.hidden}
                  hidden={option.hidden}
                  style={option.hidden ? { display: "none" } : undefined}
                  label={option.label}
                  value={option.value}
                >
                  <span className="flex min-w-0 flex-1 items-start justify-between gap-2">
                    <span className="grid min-w-0 gap-0.5">
                      <BaseSelect.ItemText className="inline-flex min-w-0 items-center gap-1.5">{option.icon}<span className="truncate">{option.label}</span></BaseSelect.ItemText>
                      {option.description ? <span className="text-ui text-cms-subtle">{option.description}</span> : null}
                    </span>
                    {option.trailing}
                  </span>
                  <BaseSelect.ItemIndicator className={cn("shrink-0 text-cms-accent", option.description && "mt-0.5")}>
                    <Check size={13} />
                  </BaseSelect.ItemIndicator>
                </BaseSelect.Item>
              ));
              return run.group === undefined ? <Fragment key={`run-${run.items[0]?.index}`}>{items}</Fragment> : (
                <BaseSelect.Group className="not-first:mt-1 not-first:border-t not-first:border-cms-line not-first:pt-1" key={`group-${run.items[0]?.index}`}>
                  <BaseSelect.GroupLabel className="px-2 pb-1 pt-1.5 text-micro font-medium uppercase tracking-label text-cms-subtle">{run.group}</BaseSelect.GroupLabel>
                  {items}
                </BaseSelect.Group>
              );
            })}
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}
