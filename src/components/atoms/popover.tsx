import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { Popover } from "@base-ui/react/popover";
import { cn } from "../../lib/class-names";
import { Bar, type BarProps } from "./bar";
import { popupClass } from "./styles";

type PopoverPopupProps = Omit<ComponentPropsWithoutRef<typeof Popover.Popup>, "className"> & {
  align?: "start" | "center" | "end";
  alignOffset?: number;
  anchor?: ComponentPropsWithoutRef<typeof Popover.Positioner>["anchor"];
  /** Width, height limits and any extra popup classes; 320px wide unless set. */
  className?: string;
  collisionAvoidance?: ComponentPropsWithoutRef<typeof Popover.Positioner>["collisionAvoidance"];
  collisionPadding?: number;
  side?: "top" | "right" | "bottom" | "left";
  sideOffset?: number;
};

/**
 * The anchored panel (Figma Popover): portal, positioner and a column popup.
 * Compose it from `PopoverHeader`, a body with no padding of its own, and `PopoverFooter`.
 */
export function PopoverPopup({ align = "end", alignOffset, anchor, children, className, collisionAvoidance, collisionPadding, side = "bottom", sideOffset = 4, ...props }: PopoverPopupProps) {
  return (
    <Popover.Portal>
      <Popover.Positioner
        align={align}
        alignOffset={alignOffset}
        anchor={anchor}
        className="z-60 outline-none"
        collisionAvoidance={collisionAvoidance}
        collisionPadding={collisionPadding}
        side={side}
        sideOffset={sideOffset}
      >
        <Popover.Popup className={cn(popupClass, "flex max-h-(--available-height) w-80 max-w-[calc(100vw-1rem)] flex-col overflow-x-hidden overflow-y-auto overscroll-contain text-ui", className)} {...props}>
          {children}
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  );
}

type PopoverHeaderProps = Omit<BarProps, "start" | "render"> &
  (
    | {
        /** The popover's title, announced as its name. */
        title: ReactNode;
        start?: never;
      }
    | {
        /** Start content for a header without a visible title (e.g. tabs); name the popup with `aria-label`. */
        start: ReactNode;
        title?: never;
      }
  );

// Plain bars, not <header> and <footer>: inside a popup those would add banner
// and contentinfo landmarks next to the page's own.

/** The header bar: a title (or other start content) and actions at the end. */
export function PopoverHeader({ start, title, ...props }: PopoverHeaderProps) {
  return <Bar start={title === undefined ? start : <Popover.Title className="m-0 truncate text-ui-lg font-semibold">{title}</Popover.Title>} {...props} />;
}

/** The footer bar: actions at the end. */
export function PopoverFooter(props: Omit<BarProps, "edge" | "render">) {
  return <Bar edge="top" {...props} />;
}
