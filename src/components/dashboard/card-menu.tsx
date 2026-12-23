import { Menu } from "@base-ui/react/menu";
import { useId, type Ref } from "react";
import { DotsThreeIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import { iconButtonVariants, MenuItems, MenuPopup, MenuSeparator, type MenuItemOption } from "../atoms";

export type CardMenuItem = MenuItemOption;

type CardMenuProps = {
  items: CardMenuItem[];
  label: string;
  /** What to know before choosing, above the items. */
  note?: string;
  /** Set both when something else on the card opens the menu too. */
  onOpenChange?: (open: boolean) => void;
  open?: boolean;
  triggerRef?: Ref<HTMLButtonElement>;
};

/** The ⋯ menu on a directory card or a table row. Danger items come last, after a separator. */
export function CardMenu({ items, label, note, onOpenChange, open, triggerRef }: CardMenuProps) {
  const noteId = useId();
  return (
    <Menu.Root onOpenChange={onOpenChange} open={open}>
      <Menu.Trigger aria-label={label} ref={triggerRef} className={cn(iconButtonVariants({ tone: "bare", size: "sm" }), "text-cms-text data-popup-open:bg-cms-raised")}>
        <DotsThreeIcon aria-hidden="true" size={14} weight="bold" />
      </Menu.Trigger>
      <MenuPopup aria-describedby={note && noteId} className="w-52">
        {note ? (
          <>
            <p className="m-0 px-2 py-1.5 wrap-anywhere text-cms-muted" id={noteId}>{note}</p>
            <MenuSeparator />
          </>
        ) : null}
        <MenuItems items={items} />
      </MenuPopup>
    </Menu.Root>
  );
}
