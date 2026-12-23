import { Switch } from "@base-ui/react/switch";
import { focusRing } from "./styles";

type ToggleProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Names the switch when no surrounding FormField label does; shown in place of On / Off. */
  label?: string;
  /** Puts the label before the switch, at the end of a row. */
  labelFirst?: boolean;
  /** More than the label says, such as which field it belongs to. */
  ariaLabel?: string;
  disabled?: boolean;
};

// Base UI Switch associates itself with a surrounding Field label automatically.
export function Toggle({ ariaLabel, checked, disabled, label, labelFirst, onChange }: ToggleProps) {
  const text = <span className={label && !labelFirst ? "text-cms-text" : "text-cms-muted"}>{label ?? (checked ? "On" : "Off")}</span>;
  return (
    <label className={`inline-flex w-fit items-center gap-2 text-ui text-cms-text ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
      {labelFirst ? text : null}
      <Switch.Root
        aria-label={ariaLabel}
        checked={checked}
        disabled={disabled}
        className={`relative h-4.5 w-8 shrink-0 rounded-full bg-cms-track p-0.75 transition-colors data-checked:bg-cms-accent ${focusRing}`}
        onCheckedChange={(value) => onChange(value)}
      >
        {/* Thumb carries the same ink token as buttons, keeping the on-state consistent with the accent action language. */}
        <Switch.Thumb className="block size-3 rounded-full bg-cms-text transition-transform data-checked:translate-x-3.5 data-checked:bg-cms-accent-ink forced-colors:forced-color-adjust-none forced-colors:bg-[CanvasText] forced-colors:data-checked:bg-[Highlight]" />
      </Switch.Root>
      {labelFirst ? null : text}
    </label>
  );
}
