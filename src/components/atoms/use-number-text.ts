import { useState, type ChangeEvent, type KeyboardEvent } from "react";
import { numberFromText, numberText } from "../../lib/number-text";

const read = (value: number | string | null) => (typeof value === "string" ? numberFromText(value) : value ?? undefined);

/**
 * What a number's text box needs. Text that isn't a number is passed on as typed, for
 * validation to refuse, never part of it as a number. Arrow Up and Down step by 1, or by
 * 10 with Shift.
 */
export function useNumberText(value: number | string | null, onValueChange: (value: number | string | null) => void) {
  // What is being typed, until the field is left.
  const [typing, setTyping] = useState<string | null>(null);
  const number = read(value);
  const change = (text: string) => {
    setTyping(text);
    onValueChange(text.trim() ? numberFromText(text) ?? text : null);
  };
  return {
    autoComplete: "off",
    inputMode: "decimal" as const,
    onBlur: () => setTyping(null),
    onChange: (event: ChangeEvent<HTMLInputElement>) => change(event.target.value),
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      const direction = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
      if (!direction || event.altKey || event.ctrlKey || event.metaKey || (number === undefined && value)) return;
      event.preventDefault();
      // Rounded to undo floating-point noise.
      change(numberText(Number(((number ?? 0) + direction * (event.shiftKey ? 10 : 1)).toPrecision(15))));
    },
    value: typing ?? (number === undefined ? value ?? "" : numberText(number))
  };
}
