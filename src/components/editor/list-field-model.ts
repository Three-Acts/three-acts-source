import { isReadOnlyField, type CmsField } from "../../cms/types";

/** How a child field sits in a list row: edited in place, or behind a popover. */
type CellKind = "text" | "number" | "boolean" | "select" | "image" | "display" | "popover";

export function cellKind(field: CmsField): CellKind {
  if (isReadOnlyField(field)) return "display";
  if (field.type === "boolean") return "boolean";
  if (field.type === "number") return "number";
  if (field.type === "select") return "select";
  if (field.type === "image") return "image";
  const format = (field as { format?: string }).format;
  if ((field.type === "text" && !format && !field.reference) || field.type === "slug") return "text";
  return "popover";
}

/** Narrow values (a checkbox, a number, a thumbnail) hug their column; the rest share the row. */
export function cellWidth(field: CmsField): "fit" | "fill" {
  return ["boolean", "number", "image"].includes(field.type) || (isReadOnlyField(field) && field.type !== "text" && field.type !== "textarea") ? "fit" : "fill";
}

/**
 * Which cell a validation message is about. Item messages read
 * "Results, item 2: Change (%) must be a number."; a single object's read
 * "Quote is required.".
 */
export function invalidCell(field: CmsField, error: string | undefined): { index: number; key: string | null } | null {
  if (!error) return null;
  const item = /, item (\d+): (.*)$/.exec(error);
  const index = item ? Number(item[1]) - 1 : field.cardinality === "multiple" ? -1 : 0;
  if (index < 0) return null;
  const rest = item ? item[2] : error;
  const child = field.type === "object" ? [...field.fields].sort((a, b) => b.label.length - a.label.length).find((candidate) => rest.startsWith(candidate.label)) : undefined;
  if (field.type === "object" && !child) return null;
  return { index, key: child?.key ?? null };
}
