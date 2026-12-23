import { Input } from "./input";
import { useNumberText } from "./use-number-text";

type NumberInputProps = {
  className?: string;
  onValueChange: (value: number | string | null) => void;
  required?: boolean;
  value: number | string | null;
};

/** One number, typed however people write it. */
export function NumberInput({ className, onValueChange, required, value }: NumberInputProps) {
  return <Input className={`tabular-nums ${className ?? ""}`} required={required} {...useNumberText(value, onValueChange)} />;
}
