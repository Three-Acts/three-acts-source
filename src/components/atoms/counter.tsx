import { cn } from "../../lib/class-names";

/**
 * A small accent count pill (Figma Counter), e.g. how many filters are applied.
 * Hidden from assistive tech: say the count in the control's own label.
 */
export function Counter({ className, value }: { className?: string; value: number }) {
  return (
    <span aria-hidden="true" className={cn("grid h-4 min-w-4 place-items-center rounded-full bg-cms-accent px-1 text-micro font-medium tabular-nums text-cms-accent-ink", className)}>
      {value}
    </span>
  );
}
