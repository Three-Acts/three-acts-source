import type { ComponentPropsWithoutRef, ReactElement, Ref } from "react";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "../../lib/class-names";
import { focusRing, forcedCurrentClass } from "./styles";

/** Classes for a tab: the underline style carries the current page; the pill style follows Base UI's `data-active`. */
function tabClass(variant: "underline" | "pill", active: boolean) {
  return variant === "underline"
    ? cn(
        "flex h-full items-center border-b-2 px-1.5 pt-0.5 text-ui font-medium transition-colors",
        active ? cn("border-cms-text text-cms-text", forcedCurrentClass) : "border-transparent text-cms-muted hover:text-cms-text",
        focusRing
      )
    : cn(
        "inline-flex h-6 pointer-coarse:min-h-10 items-center gap-1.5 rounded-cms px-2 text-ui text-cms-muted transition-colors hover:bg-cms-surface data-active:bg-cms-raised data-active:text-cms-text",
        focusRing
      );
}

type TabProps = ComponentPropsWithoutRef<"a"> & {
  /** Underline tabs: the current page (sets `aria-current`). Pill tabs take their state from the Base UI tab they render. */
  active?: boolean;
  ref?: Ref<HTMLElement>;
  /** Compose with a Base UI part, e.g. `<Tabs.Tab value="write" />` for a pill. A link by default. */
  render?: ReactElement<Record<string, unknown>>;
  variant?: "underline" | "pill";
};

/** One tab (Figma Tab): Style=Underline in the dashboard top bar, Style=Pill in the editor's Write / Preview row. */
export function Tab({ active = false, className, ref, render, variant = "underline", ...props }: TabProps) {
  return useRender({
    defaultTagName: "a",
    ref,
    render,
    props: {
      "aria-current": variant === "underline" && active ? "page" : undefined,
      ...props,
      className: cn(tabClass(variant, active), className)
    }
  });
}
