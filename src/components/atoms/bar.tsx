import type { ComponentPropsWithoutRef, ReactElement, ReactNode, Ref } from "react";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "../../lib/class-names";

export type BarProps = ComponentPropsWithoutRef<"div"> & {
  /** The 1px line: under the bar (headers, the default), over it (footers) or none. */
  edge?: "bottom" | "top" | "none";
  /** A cell flush with the left edge, such as the top bars' brand mark; the row continues 8px after it. */
  leading?: ReactNode;
  /** Fills the row, left-aligned: titles, tabs, the back button. */
  start?: ReactNode;
  /** Hugs the right edge: actions, 6px apart like every action group. */
  end?: ReactNode;
  /** Compose with a semantic tag or a Base UI part, e.g. `<header />`, `<footer />` or `<Tabs.List />`. */
  render?: ReactElement<Record<string, unknown>>;
  /** One ref, or several (a part that measures itself and its caller's). */
  ref?: Ref<HTMLElement> | Ref<HTMLElement>[];
};

const edgeClass = { bottom: "border-b border-cms-line", top: "border-t border-cms-line", none: "" } as const;

/**
 * The one bar every header, toolbar, tab row and footer is built on (Figma
 * "Bar"): 40px tall (`h-bar`), 12px sides, 8px gaps, content centred. Parts
 * that lay themselves out go in `children`, straight into the row after
 * `start`; most bars only need `start` and `end`. Each slot is as tall as the
 * bar, so a part can fill it (the top bar's underlined tabs). Ordinary DOM
 * props and the ref reach the rendered element.
 */
export function Bar({ children, className, edge = "bottom", end, leading, ref, render, start, ...props }: BarProps) {
  return useRender({
    defaultTagName: "div",
    ref,
    render,
    props: {
      ...props,
      className: cn("flex h-bar shrink-0 items-center gap-2 pr-3 pointer-coarse:h-auto pointer-coarse:min-h-bar pointer-coarse:py-1", leading ? "pl-0" : "pl-3", edgeClass[edge], className),
      children: (
        <>
          {leading ? <div className="flex h-full shrink-0 items-center">{leading}</div> : null}
          {start ? <div className="flex h-full min-w-0 flex-1 items-center gap-2">{start}</div> : null}
          {children}
          {end ? <div className="ml-auto flex h-full shrink-0 items-center gap-1.5">{end}</div> : null}
        </>
      )
    }
  });
}
