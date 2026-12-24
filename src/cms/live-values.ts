export type LiveItem = {
  key: string;
  label: string;
  version: number;
  value: unknown;
  available: number | null;
  capacity: number | null;
  editable: boolean;
  redacted?: boolean;
};

export function displayValue(value: unknown, redacted = false) {
  if (redacted) return "Managed by agency";
  if (typeof value === "boolean") return value ? "On" : "Off";
  if (typeof value === "string") return value.trim() ? value : "Empty";
  if (typeof value === "number") return String(value);
  return value === null ? "—" : "Managed by agency";
}

export function canEdit(item: LiveItem) {
  return item.editable && (item.capacity !== null || ["string", "number", "boolean"].includes(typeof item.value));
}

type LiveChange = { key: string; version: number; value?: string | number | boolean; capacity?: number };

/** Never post definitions, generated totals or unchanged fields back to the API. */
export function liveChange(item: LiveItem, input: string, capacity: string): { error?: string; patch?: LiveChange } {
  if (!canEdit(item)) return {};
  const patch: LiveChange = { key: item.key, version: item.version };
  if (item.capacity !== null && capacity !== String(item.capacity)) {
    const count = Number(capacity);
    if (!/^\d+$/.test(capacity) || count > 2147483647) return { error: "Enter a whole number between 0 and 2,147,483,647." };
    const reserved = item.capacity - (item.available ?? 0);
    if (count < reserved) return { error: `At least ${reserved} needed for existing reservations.` };
    if (count !== item.capacity) patch.capacity = count;
  }
  if (typeof item.value === "number") {
    const next = Number(input);
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(input) || !Number.isFinite(next) || Math.abs(next) > Number.MAX_SAFE_INTEGER) {
      return { error: "Enter a valid number." };
    }
    if (next !== item.value) patch.value = next;
  } else if (typeof item.value === "string" && input !== item.value) {
    if (input.length > 4096) return { error: "Use up to 4,096 characters." };
    patch.value = input;
  } else if (typeof item.value === "boolean" && input !== String(item.value)) {
    if (input !== "true" && input !== "false") return { error: "Choose On or Off." };
    patch.value = input === "true";
  }
  return patch.value !== undefined || patch.capacity !== undefined ? { patch } : {};
}
