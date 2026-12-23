import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { Fragment } from "react";
import { Menu } from "@base-ui/react/menu";
import { cn } from "../../lib/class-names";
import { popupClass } from "./styles";

/** One row of a menu (Figma Menu / Item): at least 30px, 6px by 8px, 8px gap, highlighted on hover and keyboard focus. */
export const menuItemClass =
  "flex min-h-7.5 cursor-default items-center gap-2 rounded-cms-sm px-2 py-1.5 outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-cms-raised";

/** A group's small uppercase label inside a menu. */
export const menuLabelClass = "px-2 pb-1 pt-1.5 text-micro font-medium uppercase tracking-label text-cms-subtle";

type MenuPopupProps = Omit<ComponentPropsWithoutRef<typeof Menu.Popup>, "className"> & {
  align?: "start" | "center" | "end";
  anchor?: ComponentPropsWithoutRef<typeof Menu.Positioner>["anchor"];
  /** Width and any extra popup classes. */
  className?: string;
  collisionPadding?: number;
  sideOffset?: number;
};

/**
 * The menu surface (Figma Menu): portal, positioner and a popup with 4px padding.
 * Fill it with `MenuItem`, `MenuSeparator`, radio items or `MenuItems`.
 */
export function MenuPopup({ align = "end", anchor, children, className, collisionPadding = 8, sideOffset = 4, ...props }: MenuPopupProps) {
  return (
    <Menu.Portal>
      <Menu.Positioner align={align} anchor={anchor} className="z-60 outline-none" collisionPadding={collisionPadding} sideOffset={sideOffset}>
        {/* No taller than the room beside the trigger: a long menu scrolls inside. */}
        <Menu.Popup className={cn(popupClass, "max-h-(--available-height) overflow-y-auto overscroll-contain p-1 text-ui", className)} {...props}>
          {children}
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  );
}

type MenuItemProps = Omit<ComponentPropsWithoutRef<typeof Menu.Item>, "className"> & {
  className?: string;
  /** Destructive: danger text and a red highlight. */
  danger?: boolean;
  /** A 13px leading icon, in the item's text colour. */
  icon?: ReactNode;
};

export function MenuItem({ children, className, danger, icon, ...props }: MenuItemProps) {
  return (
    <Menu.Item className={cn(menuItemClass, danger && "text-cms-danger data-highlighted:bg-cms-danger-surface", className)} {...props}>
      {/* The icon takes the item's colour, as Figma's Menu / Item draws it. */}
      {icon ? <span aria-hidden="true" className="grid size-3.25 shrink-0 place-items-center">{icon}</span> : null}
      {children}
    </Menu.Item>
  );
}

export function MenuSeparator({ className }: { className?: string }) {
  return <Menu.Separator className={cn("mx-1 my-1 h-px bg-cms-line", className)} />;
}

export type MenuItemOption = {
  disabled?: boolean;
  /** Destructive: danger text, after a separator. */
  danger?: boolean;
  icon?: ReactNode;
  label: string;
  onSelect: () => void;
};

/** A menu's items in order. Danger items come last, after a separator. */
export function MenuItems({ items }: { items: MenuItemOption[] }) {
  return items.map((item, index) => (
    <Fragment key={item.label}>
      {item.danger && index > 0 && !items[index - 1].danger ? <MenuSeparator /> : null}
      <MenuItem danger={item.danger} disabled={item.disabled} icon={item.icon} onClick={item.onSelect}>
        {item.label}
      </MenuItem>
    </Fragment>
  ));
}
