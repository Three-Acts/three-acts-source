import type { ComponentPropsWithRef, ReactElement } from "react";
import { ChevronDown } from "lucide-react";
import { Menu } from "@base-ui/react/menu";
import { cn } from "../../lib/class-names";
import { buttonVariants, type ButtonSize, type ButtonVariant } from "./styles";
import { MenuItems, MenuPopup } from "./menu";
import { Button } from "./button";

export type SplitButtonOption = {
  disabled?: boolean;
  label: string;
  onSelect: () => void;
};

/** Same shape as `SplitButtonOption` — kept as its own name for `MenuButton` call sites. */
export type MenuButtonOption = SplitButtonOption;

type SplitButtonProps = {
  /** Disables the whole control (both the primary action and the dropdown), e.g. while a request is in flight. */
  disabled?: boolean;
  label: string;
  onClick: () => void;
  options: SplitButtonOption[];
  /** Disables just the primary action (e.g. the record is already in that state) — the dropdown stays usable. */
  primaryDisabled?: boolean;
};

export function SplitButton({ disabled, label, onClick, options, primaryDisabled }: SplitButtonProps) {
  return (
    <div className="inline-flex">
      <Button className="rounded-r-none" disabled={disabled || primaryDisabled} onClick={onClick} variant="primary">
        {label}
      </Button>
      <Menu.Root>
        <Menu.Trigger
          aria-label="More publish options"
          className={cn(buttonVariants({ variant: "primary" }), "w-8 pointer-coarse:w-10 rounded-l-none border-l border-cms-accent-press px-1 pointer-coarse:min-h-10")}
          disabled={disabled}
        >
          <ChevronDown size={12} />
        </Menu.Trigger>
        <MenuPopup className="min-w-46">
          <MenuItems items={options} />
        </MenuPopup>
      </Menu.Root>
    </div>
  );
}

type MenuButtonProps = Omit<ComponentPropsWithRef<typeof Menu.Trigger>, "children" | "className"> & {
  align?: "end" | "start";
  className?: string;
  /** Compose the trigger with a Base UI part, e.g. `<Toolbar.Button />` for a toolbar-hosted menu. */
  render?: ReactElement<Record<string, unknown>>;
  label: string;
  options: MenuButtonOption[];
  /** `md` when it shares a row with a text field (the records toolbar). */
  size?: ButtonSize;
  variant?: ButtonVariant;
};

/** A single trigger that opens a menu of actions — `SplitButton`'s non-split sibling. */
export function MenuButton({ align = "end", className, disabled, label, options, render, size, variant = "normal", ...triggerProps }: MenuButtonProps) {
  return (
    <Menu.Root>
      <Menu.Trigger {...triggerProps} className={cn(buttonVariants({ variant, size }), "gap-1.5 pointer-coarse:min-h-10", className)} disabled={disabled} render={render}>
        {label}
        <ChevronDown size={13} />
      </Menu.Trigger>
      <MenuPopup align={align} className="min-w-46">
        <MenuItems items={options} />
      </MenuPopup>
    </Menu.Root>
  );
}
