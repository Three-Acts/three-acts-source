import { useState } from "react";
import { numberFromText, numberText } from "../../lib/number-text";
import { Input } from "./input";

type NumberInputProps = {
  className?: string;
  /** Text that isn't a number arrives as typed, for validation to refuse. Never part of it as a number. */
  onValueChange: (value: number | string | null) => void;
  required?: boolean;
  value: number | string | null;
};

const read = (value: number | string | null) => (typeof value === "string" ? numberFromText(value) : value ?? undefined);

/** One number, typed however people write it. Arrow Up and Down step by 1, or by 10 with Shift. */
export function NumberInput({ className, onValueChange, required, value }: NumberInputProps) {
  // What is being typed, until the field is left.
  const [typing, setTyping] = useState<string | null>(null);
  const number = read(value);
  const change = (text: string) => {
    setTyping(text);
    onValueChange(text.trim() ? numberFromText(text) ?? text : null);
  };
  return (
    <Input
      autoComplete="off"
      className={`tabular-nums ${className ?? ""}`}
      inputMode="decimal"
      onBlur={() => setTyping(null)}
      onChange={(event) => change(event.target.value)}
      onKeyDown={(event) => {
        const direction = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
        if (!direction || event.altKey || event.ctrlKey || event.metaKey || (number === undefined && value)) return;
        event.preventDefault();
        // Rounded to undo floating-point noise.
        change(numberText(Number(((number ?? 0) + direction * (event.shiftKey ? 10 : 1)).toPrecision(15))));
      }}
      required={required}
      value={typing ?? (number === undefined ? value ?? "" : numberText(number))}
    />
  );
}
