import type { ReactNode } from "react";
import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { cn } from "../../lib/class-names";
import { segmentItemClass } from "./styles";
import { Tooltip } from "./tooltip";

type SegmentedControlProps<TValue extends string> = {
  "aria-label": string;
  children: ReactNode;
  /** No item is pressed when the value matches none of them. */
  value: TValue | null;
  onValueChange: (value: TValue) => void;
};

/**
 * One choice among a few icon items (device widths, views), sunk into a 28px
 * well. A trailing control that isn't a choice, such as a "…" menu, can sit
 * inside it styled with `segmentItemClass` (and `segmentActiveClass` when its
 * choice is the current one).
 */
export function SegmentedControl<TValue extends string>({ children, onValueChange, value, ...props }: SegmentedControlProps<TValue>) {
  return (
    <ToggleGroup
      aria-label={props["aria-label"]}
      className="flex h-7 shrink-0 items-center gap-0.5 rounded-cms border border-cms-line-strong bg-cms-surface p-px shadow-[inset_0_2px_6px_rgba(0,0,0,0.15)]"
      onValueChange={(next) => {
        // A second press on the pressed item would empty the group; keep the choice.
        const chosen = next[0] as TValue | undefined;
        if (chosen) onValueChange(chosen);
      }}
      value={value ? [value] : []}
    >
      {children}
    </ToggleGroup>
  );
}

type ItemProps = { icon: ReactNode; label: string; value: string };

export function SegmentedControlItem({ icon, label, value }: ItemProps) {
  return (
    <Tooltip content={label}>
      <Toggle aria-label={label} className={cn(segmentItemClass, "data-pressed:bg-cms-raised data-pressed:text-cms-text data-pressed:shadow-[inset_0_0.5px_0.5px_rgba(255,255,255,0.1),0_0.5px_0.5px_rgba(0,0,0,0.8)]")} value={value}>
        {icon}
      </Toggle>
    </Tooltip>
  );
}
