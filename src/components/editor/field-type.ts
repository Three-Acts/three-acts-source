import type { CmsField } from "../../cms/types";

export type FieldTypeName =
  | "text" | "longText" | "richText" | "slug" | "tags" | "number" | "date" | "toggle" | "select"
  | "reference" | "link" | "image" | "gallery" | "video" | "file" | "asset" | "list" | "code";

/** What an editor would call the field's type, in the order `FieldControl` picks its control. A read-only field keeps the type of the value it holds. */
export function fieldTypeName(field: CmsField): FieldTypeName {
  if (field.type === "reference") return "reference";
  if (field.cardinality === "multiple" || field.type === "object") return "list";
  switch (field.type) {
    case "slug":
    case "number":
    case "select":
    case "link":
    case "image":
    case "video":
    case "file":
    case "asset":
      return field.type;
    case "image-gallery":
      return "gallery";
    case "datetime":
      return "date";
    case "boolean":
      return "toggle";
  }
  if (field.format === "json" || field.format === "json-ld") return "code";
  if (field.format === "rich-text") return "richText";
  if (field.format === "tags") return "tags";
  // A text field that stores another item's slug is picked like any reference.
  if (field.type === "text" && field.reference) return "reference";
  return field.type === "textarea" ? "longText" : "text";
}
