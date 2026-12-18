import type { ComponentPropsWithRef } from "react";
import { cn } from "../../lib/class-names";
import { focusRing, forcedCurrentClass } from "./styles";

/** Underlined navigation link in the dashboard top bar. */
export function Tab({ active = false, className, ...props }: ComponentPropsWithRef<"a"> & { active?: boolean }) {
  return (
    <a
      aria-current={active ? "page" : undefined}
      {...props}
      className={cn(
        "flex h-full items-center border-b-2 px-1.5 pt-0.5 text-ui font-medium transition-colors",
        active ? cn("border-cms-text text-cms-text", forcedCurrentClass) : "border-transparent text-cms-muted hover:text-cms-text",
        focusRing,
        className
      )}
    />
  );
}
