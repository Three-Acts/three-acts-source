import type { ReactNode } from "react";
import { ContextMenu as BaseContextMenu } from "@base-ui/react/context-menu";
import { MenuItems, MenuPopup, type MenuItemOption } from "./menu";

/** How someone who can't see the menu learns it's there. */
export const CONTEXT_MENU_HINT = "Right-click or press Shift and F10 for its menu.";

/** Right-click, or a long press on touch, opens the menu at the pointer. Shift+F10 opens it from the keyboard, on a Mac too. */
export function ContextMenu({ children, items }: { children: ReactNode; items: MenuItemOption[] }) {
  return (
    <BaseContextMenu.Root>
      <BaseContextMenu.Trigger
        className="data-popup-open:*:bg-cms-surface data-popup-open:*:text-cms-text data-popup-open:*:aria-[current]:bg-cms-raised"
        onKeyDown={(event) => {
          if (event.key !== "F10" || !event.shiftKey) return;
          event.preventDefault();
          const { bottom, left } = event.currentTarget.getBoundingClientRect();
          event.target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: left + 24, clientY: bottom - 4 }));
        }}
      >
        {children}
      </BaseContextMenu.Trigger>
      <MenuPopup align="start" className="w-52" sideOffset={0}>
        <MenuItems items={items} />
      </MenuPopup>
    </BaseContextMenu.Root>
  );
}
