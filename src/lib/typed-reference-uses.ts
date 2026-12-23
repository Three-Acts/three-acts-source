import { typedReferenceDetails, typedReferenceSources, type ReferenceUse } from "@three-acts/authoring/cms";
import type { CmsCollection, CmsDataAdapter, CmsRecord } from "../cms/types";

export { typedReferenceSources };

/** The Relations summary shows each referring record once. The delete review checks
 * every field and fails closed if a legacy object cannot be read. */
export function typedReferenceUses(collection: CmsCollection, records: readonly CmsRecord[], targetCollectionId: string, recordIds: string | readonly string[]): ReferenceUse[] {
  const targets = new Set(typeof recordIds === "string" ? [recordIds] : recordIds);
  return records.flatMap((record) => {
    // An item that is itself one of the targets leaves with them.
    if (collection.id === targetCollectionId && targets.has(record.id)) return [];
    try {
      const details = typedReferenceDetails(collection, [record], targetCollectionId, targets);
      if (details.length === 0) return [];
      return [{ ...details[0], fieldLabel: details.map((use) => use.fieldLabel).join(", ") }];
    } catch {
      // An unreadable item must not hide other rows in this non-destructive overview.
      return [];
    }
  });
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
  recordIds: string | readonly string[]
): Promise<{ uses: ReferenceUse[]; complete: boolean }> {
  const groups = await Promise.allSettled(typedReferenceSources(registry, targetCollectionId).map(async (collection) => {
    const { records } = await data.listRecords(collection.id);
    return typedReferenceUses(collection, records, targetCollectionId, recordIds);
  }));
  return {
    uses: mergeReferenceUses(...groups.flatMap((group) => group.status === "fulfilled" ? [group.value] : [])),
    complete: groups.every((group) => group.status === "fulfilled")
  };
}
