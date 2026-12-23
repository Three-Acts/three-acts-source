import { CheckIcon, MinusIcon } from "@phosphor-icons/react";
import { Checkbox as BaseCheckbox } from "@base-ui/react/checkbox";
import { cn } from "../../lib/class-names";
import { focusRing } from "./styles";

type CheckboxProps = {
  /** The id of text that says more, such as why it's locked. */
  ariaDescribedBy?: string;
  ariaLabel?: string;
  checked: boolean;
  className?: string;
  disabled?: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  /** -1 for a pointer shortcut that duplicates a keyboard path (a card's select box). */
  tabIndex?: number;
};

export function Checkbox({ ariaDescribedBy, ariaLabel, checked, className, disabled, indeterminate, onChange, tabIndex }: CheckboxProps) {
  return (
    <BaseCheckbox.Root
      aria-describedby={ariaDescribedBy}
      aria-label={ariaLabel}
      checked={checked}
      className={cn(
        "grid size-4 place-items-center rounded-cms-sm border border-cms-track bg-cms-surface text-cms-accent-ink transition-colors",
        "data-checked:border-cms-accent data-checked:bg-cms-accent",
        "data-indeterminate:border-cms-accent data-indeterminate:bg-cms-accent",
        "data-disabled:opacity-50",
        focusRing,
        className
      )}
      disabled={disabled}
      indeterminate={indeterminate}
      onCheckedChange={(value) => onChange(value === true)}
      // Passing undefined overrides Base UI's keyboard stop on its non-native checkbox.
      {...(tabIndex === undefined || disabled ? {} : { tabIndex })}
    >
      <BaseCheckbox.Indicator className="flex">
        {indeterminate ? <MinusIcon aria-hidden="true" size={11} weight="bold" /> : <CheckIcon aria-hidden="true" size={11} weight="bold" />}
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  );
}
