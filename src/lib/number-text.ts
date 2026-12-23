const currencies = new Set(Intl.supportedValuesOf("currency"));

/**
 * The number somebody typed or pasted, or undefined when the text as a whole isn't one,
 * so that part of a number is never taken for all of it. The tables show "$1,299.00", so a
 * comma before three digits groups thousands. Before any other count it is a decimal comma.
 */
export function numberFromText(text: string): number | undefined {
  // A tab or line break stands between two values, such as two spreadsheet cells.
  const typed = text.trim();
  if (/[\t\n\v\f\r\u2028\u2029]/.test(typed)) return undefined;
  const [, sign, before, body, after] = /^([+-]?)(?:(?:\p{Sc}|[A-Z]{1,2}\$|([A-Z]{3})\s|R(?=[\s\d]))\s*)?([\d.,\s]*\d[\d.,]*)(?:\s*(?:\p{Sc}|([A-Z]{3})))?$/u.exec(typed.replace("−", "-")) ?? [];
  if ([before, after].some((code) => code && !currencies.has(code))) return undefined;
  if (!body) return undefined;
  const plain = /^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d*)?$/.test(body) ? body.replaceAll(",", "")
    : /^[1-9]\d{0,2}(?:\s\d{3})+(?:[.,]\d*)?$/.test(body) ? body.replace(/\s/g, "").replace(",", ".")
    : /^[1-9]\d{0,2}(?:\.\d{3})+,\d*$|^[1-9]\d{0,2}(?:\.\d{3}){2,}$/.test(body) ? body.replaceAll(".", "").replace(",", ".")
    : body.replace(/^(\d*),(\d*)$/, "$1.$2");
  return /^(?:\d+\.?\d*|\.\d+)$/.test(plain) ? Number(sign + plain) : undefined;
}

/** A stored number as it reads while editing: no grouping, no rounding and no exponent. */
export const numberText = (value: number) => new Intl.NumberFormat("en", { useGrouping: false, maximumFractionDigits: 20 }).format(value);
