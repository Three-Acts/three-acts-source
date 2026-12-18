import type { ComponentPropsWithRef, ReactElement } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";
import { Menu } from "@base-ui/react/menu";
import { cn } from "../../lib/class-names";
import { buttonVariants, type ButtonSize, type ButtonVariant } from "./styles";
import { MenuItems, MenuPopup } from "./menu";
import { Button } from "./button";

const splitDown = new URL("../../assets/icons/split-down.svg", import.meta.url).href;
const splitUp = new URL("../../assets/icons/split-up.svg", import.meta.url).href;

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
  /** Omit when the label and chevron both open the same choice of actions. */
  onClick?: () => void;
  options: SplitButtonOption[];
  /** Disables just the primary action (e.g. the record is already in that state) — the dropdown stays usable. */
  primaryDisabled?: boolean;
};

export function SplitButton({ disabled, label, onClick, options, primaryDisabled }: SplitButtonProps) {
  const chevron = (
    <>
      <img alt="" className="group-data-popup-open:hidden" src={splitDown} />
      <img alt="" className="hidden group-data-popup-open:block" src={splitUp} />
    </>
  );
  const popup = <MenuPopup className="min-w-46"><MenuItems items={options} /></MenuPopup>;
  if (!onClick) {
    return (
      <Menu.Root>
        <Menu.Trigger
          className={cn(buttonVariants({ variant: "primary" }), "group gap-0 overflow-hidden p-0 aria-expanded:bg-cms-accent")}
          disabled={disabled}
        >
          <span className="px-2">{label}</span>
          <span className="grid h-full w-8 place-items-center border-l border-cms-accent-press group-data-popup-open:bg-cms-accent-press pointer-coarse:w-10">
            {chevron}
          </span>
        </Menu.Trigger>
        {popup}
      </Menu.Root>
    );
  }
  return (
    <div className="inline-flex">
      <Button className="rounded-r-none" disabled={disabled || primaryDisabled} onClick={onClick} variant="primary">
        {label}
      </Button>
      <Menu.Root>
        <Menu.Trigger
          aria-label={`More options for ${label}`}
          className={cn(buttonVariants({ variant: "primary" }), "group w-8 pointer-coarse:w-10 rounded-l-none border-l border-cms-accent-press px-1 pointer-coarse:min-h-10")}
          disabled={disabled}
        >
          {chevron}
        </Menu.Trigger>
        {popup}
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
        <CaretDownIcon aria-hidden="true" size={13} />
      </Menu.Trigger>
      <MenuPopup align={align} className="min-w-46">
        <MenuItems items={options} />
      </MenuPopup>
    </Menu.Root>
  );
}
