import { parseMultipleValue, parseObjectValue, type ReferenceUse } from "@three-acts/authoring/cms";
import type { CmsCollection, CmsDataAdapter, CmsField, CmsRecord, CmsRecordValue } from "../cms/types";

function hasTarget(fields: readonly CmsField[], targetCollectionId: string): boolean {
  return fields.some((field) => field.type === "reference" ? field.collectionId === targetCollectionId : field.type === "object" && hasTarget(field.fields, targetCollectionId));
}

/** Registry collections that can contain a typed ID reference to this collection. */
export function typedReferenceSources(registry: readonly CmsCollection[], targetCollectionId: string): CmsCollection[] {
  return registry.filter((collection) => hasTarget(collection.fields, targetCollectionId));
}

function pointsAt(fields: readonly CmsField[], values: Record<string, CmsRecordValue>, targetCollectionId: string, recordId: string): boolean {
  return fields.some((field) => {
    if (field.type !== "object" && field.type !== "reference") return false;
    try {
      const raw = values[field.key];
      const items = field.cardinality === "multiple" ? parseMultipleValue(raw) : [raw];
      return items.some((item) => {
        if (field.type === "reference") return field.collectionId === targetCollectionId && item === recordId;
        const object = parseObjectValue(item);
        return object ? pointsAt(field.fields, object.values, targetCollectionId, recordId) : false;
      });
    } catch {
      // Unreadable legacy structured data cannot establish a reference.
      return false;
    }
  });
}

/** Incoming typed references, including nested/multiple fields and live snapshots. */
export function typedReferenceUses(collection: CmsCollection, records: readonly CmsRecord[], targetCollectionId: string, recordId: string): ReferenceUse[] {
  return records
    .filter((record) => pointsAt(collection.fields, record.values, targetCollectionId, recordId) || Boolean(record.liveValues && pointsAt(collection.fields, record.liveValues, targetCollectionId, recordId)))
    .map((record) => ({
      collectionId: collection.id,
      collectionLabel: collection.label,
      id: record.id,
      title: String((collection.titleField ? record.values[collection.titleField] : "") || "Untitled")
    }));
}

/** One incoming item may point at a record through several fields/snapshots. */
export function mergeReferenceUses(...groups: ReadonlyArray<readonly ReferenceUse[]>): ReferenceUse[] {
  const merged = new Map<string, ReferenceUse>();
  for (const group of groups) for (const use of group) merged.set(`${use.collectionId}:${use.id}`, use);
  return [...merged.values()];
}

/** Searches the site registry loaded from the selected backend, including extensions. */
export async function loadTypedReferenceUses(
  data: Pick<CmsDataAdapter, "listRecords">,
  registry: readonly CmsCollection[],
  targetCollectionId: string,
  recordId: string
): Promise<{ uses: ReferenceUse[]; complete: boolean }> {
  const groups = await Promise.allSettled(typedReferenceSources(registry, targetCollectionId).map(async (collection) => {
    const { records } = await data.listRecords(collection.id);
    return typedReferenceUses(collection, records, targetCollectionId, recordId);
  }));
  return {
    uses: mergeReferenceUses(...groups.flatMap((group) => group.status === "fulfilled" ? [group.value] : [])),
    complete: groups.every((group) => group.status === "fulfilled")
  };
}
