import type { CmsCollection, CmsCollectionSummary, CmsRecord, ListColumn } from "../cms/types";
import { referenceOptions } from "../components/editor/reference-options";

export type ReferenceTarget = { collectionId: string; valueField: string };

/** Stored value -> target record title, for one target collection. */
export type ReferenceLabelIndex = ReadonlyMap<string, string>;

export type ResolvedReference =
  | { kind: "empty" }
  | { kind: "label"; label: string; value: string }
  /** The target loaded but holds no record with this value. */
  | { kind: "missing"; value: string }
  /** The target is still loading or failed to load: show the raw value, never a "missing" claim. */
  | { kind: "raw"; value: string };

export function buildReferenceLabelIndex(collection: CmsCollection, records: CmsRecord[], valueField: string): ReferenceLabelIndex {
  return new Map(referenceOptions(collection, records, valueField).map((option) => [option.value, option.label]));
}

export function resolveReferenceLabel(index: ReferenceLabelIndex | undefined, value: unknown, settled = index !== undefined): ResolvedReference {
  const stored = String(value ?? "");
  if (!stored.trim()) return { kind: "empty" };
  const label = index?.get(stored);
  if (label !== undefined) return { kind: "label", label, value: stored };
  return settled && index ? { kind: "missing", value: stored } : { kind: "raw", value: stored };
}

/** The list columns of `collection` that hold a reference, keyed by column key. */
export function referenceColumns(collection: Pick<CmsCollectionSummary, "fields" | "listColumns">): Map<string, ReferenceTarget> {
  const targets = new Map<string, ReferenceTarget>();
  const columnKeys = new Set(collection.listColumns.map((column: ListColumn) => column.key));
  for (const field of collection.fields) {
    if (columnKeys.has(field.key) && field.type === "reference" && field.cardinality !== "multiple") {
      targets.set(field.key, { collectionId: field.collectionId, valueField: "$id" });
    }
    if (columnKeys.has(field.key) && field.type === "text" && "reference" in field && field.reference) {
      targets.set(field.key, { collectionId: field.reference.collectionId, valueField: field.reference.valueField });
    }
  }
  return targets;
}
