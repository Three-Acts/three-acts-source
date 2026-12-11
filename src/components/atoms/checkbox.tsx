import { Check, Minus } from "lucide-react";
import { Checkbox as BaseCheckbox } from "@base-ui/react/checkbox";
import { cn } from "../../lib/class-names";
import { focusRing } from "./styles";

type CheckboxProps = {
  ariaLabel?: string;
  checked: boolean;
  className?: string;
  disabled?: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  /** -1 for a pointer shortcut that duplicates a keyboard path (a card's select box). */
  tabIndex?: number;
};

export function Checkbox({ ariaLabel, checked, className, disabled, indeterminate, onChange, tabIndex }: CheckboxProps) {
  return (
    <BaseCheckbox.Root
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
      tabIndex={tabIndex}
    >
      <BaseCheckbox.Indicator className="flex">
        {indeterminate ? <Minus size={11} strokeWidth={3} /> : <Check size={11} strokeWidth={3} />}
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  );
}
