import { Switch } from "@base-ui/react/switch";
import { focusRing } from "./styles";

type ToggleProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Names the switch when no surrounding FormField label does; shown in place of On / Off. */
  label?: string;
  disabled?: boolean;
};

// Base UI Switch associates itself with a surrounding Field label automatically.
export function Toggle({ checked, disabled, label, onChange }: ToggleProps) {
  return (
    <label className={`inline-flex w-fit items-center gap-2 text-ui text-cms-text ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
      <Switch.Root
        checked={checked}
        disabled={disabled}
        className={`relative h-4.5 w-8 shrink-0 rounded-full bg-cms-track p-0.75 transition-colors data-checked:bg-cms-accent ${focusRing}`}
        onCheckedChange={(value) => onChange(value)}
      >
        {/* Thumb carries the same ink token as buttons, keeping the on-state consistent with the accent action language. */}
        <Switch.Thumb className="block size-3 rounded-full bg-cms-text transition-transform data-checked:translate-x-3.5 data-checked:bg-cms-accent-ink" />
      </Switch.Root>
      <span className={label ? "text-cms-text" : "text-cms-muted"}>{label ?? (checked ? "On" : "Off")}</span>
    </label>
  );
}
