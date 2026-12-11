import { Lock, type LucideIcon } from "lucide-react";
import { cn } from "../../lib/class-names";
import { Tooltip } from "./tooltip";

type ReadOnlyHintProps = {
  className?: string;
  /** Why it can't be edited, as a tooltip and for screen readers. */
  hint?: string;
  /** A lock by default; a calculated value shows a calculator. */
  icon?: LucideIcon;
};

/** The icon in a read-only value's trailing slot, saying why it can't be edited. */
export function ReadOnlyHint({ className, hint = "Set by the site", icon: Icon = Lock }: ReadOnlyHintProps) {
  return (
    <Tooltip align="end" content={hint} side="bottom">
      <span className={cn("inline-flex shrink-0 items-center text-cms-subtle", className)}>
        <Icon aria-hidden="true" size={12} />
        <span className="sr-only">{hint}</span>
      </span>
    </Tooltip>
  );
}
