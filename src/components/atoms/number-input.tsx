import { NumberField } from "@base-ui/react/number-field";
import { cn } from "../../lib/class-names";
import { inputVariants } from "./styles";

type NumberInputProps = {
  className?: string;
  onValueChange: (value: number | null) => void;
  required?: boolean;
  value: number | null;
};

// Base UI NumberField: keyboard stepping (Arrow Up and Down), wheel/scrub
// guards, and locale-aware parsing that a bare `<input type="number">` does
// not provide. A plain input as in the frames: no stepper buttons.
export function NumberInput({ className, onValueChange, required, value }: NumberInputProps) {
  return (
    <NumberField.Root
      className={className}
      // Base UI formats through Intl, which groups thousands and rounds to 3
      // decimals by default. Collection Fields store raw numbers, so keep the
      // display faithful to the stored value.
      format={{ useGrouping: false, maximumFractionDigits: 20 }}
      onValueChange={(next) => onValueChange(next)}
      required={required}
      value={value}
    >
      <NumberField.Input className={cn(inputVariants(), "h-control-sm tabular-nums")} />
    </NumberField.Root>
  );
}
