import { useState, type ReactNode } from "react";
import { Menu } from "@base-ui/react/menu";
import { Check } from "lucide-react";
import { cn } from "../../lib/class-names";
import { menuItemClass, MenuPopup } from "../atoms";

export type RoleOption<T extends string> = {
  value: T;
  label: string;
  /** What the role can do, under its name. */
  description: string;
  icon: ReactNode;
  disabled?: boolean;
};

/** Something the picker opens against: a row's role cell, measured when the menu positions. */
export type RoleMenuAnchor = { getBoundingClientRect: () => DOMRect; contextElement?: Element };

type RoleMenuProps<T extends string> = {
  anchor: RoleMenuAnchor | null;
  label: string;
  onClose: () => void;
  onSelect: (role: T) => void;
  open: boolean;
  options: RoleOption<T>[];
  value: T | undefined;
};

/**
 * The role picker that Change role opens under a row, with the current role
 * ticked and what each role can do. Picking a role applies it straight away.
 */
export function RoleMenu<T extends string>({ anchor, label, onClose, onSelect, open, options, value }: RoleMenuProps<T>) {
  // Callers clear the row as the menu closes; keep its role and position until the close animation ends,
  // so the tick doesn't vanish, the popup doesn't jump, and the radio group stays controlled.
  const [last, setLast] = useState({ anchor, value });
  if ((anchor && anchor !== last.anchor) || (value !== undefined && value !== last.value)) setLast({ anchor: anchor ?? last.anchor, value: value ?? last.value });
  const shownValue = value ?? last.value;
  return (
    <Menu.Root onOpenChange={(next) => !next && onClose()} open={open}>
      <MenuPopup align="start" anchor={anchor ?? last.anchor} aria-label={label} className="w-77.5">
        <Menu.RadioGroup
          onValueChange={(next: T) => {
            if (next !== shownValue) onSelect(next);
          }}
          value={shownValue ?? null}
        >
          {options.map((option) => (
            <Menu.RadioItem
              className={cn(menuItemClass, "items-start p-2")}
              closeOnClick
              disabled={option.disabled}
              key={option.value}
              value={option.value}
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-center gap-1.5 text-field text-cms-text">
                  <span aria-hidden="true" className="grid size-3.5 place-items-center text-cms-muted">{option.icon}</span>
                  {option.label}
                </span>
                <span className="text-ui text-cms-subtle">{option.description}</span>
              </span>
              <Menu.RadioItemIndicator className="mt-0.5 text-cms-accent">
                <Check aria-hidden="true" size={13} />
              </Menu.RadioItemIndicator>
            </Menu.RadioItem>
          ))}
        </Menu.RadioGroup>
      </MenuPopup>
    </Menu.Root>
  );
}
