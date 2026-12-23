import { referencingFields, type ReferenceUse } from "@three-acts/authoring/cms";
import type { CmsDataAdapter } from "../cms/types";

/**
 * Which records point at which value, for every collection other collections
 * reference (authors and categories by slug, products by id…). References
 * are stored by value, so before a value moves or its record is deleted the
 * CMS says who uses it. One index per data adapter and target collection,
 * shared by the editor and the table; reloaded when a referencing collection
 * is written.
 */

type Index = Map<string, ReferenceUse[]>;
type Entry = { index: Index | null; pending: Promise<void> | null; stale: boolean; loadedAt: number };

const FRESH_MS = 15_000;
const caches = new WeakMap<CmsDataAdapter, Map<string, Entry>>();
const knownAdapters = new Set<CmsDataAdapter>();
const listeners = new Set<() => void>();

const keyOf = (valueField: string, value: string) => `${valueField}\u0000${value}`;

function entryFor(data: CmsDataAdapter, targetCollectionId: string): Entry {
  let cache = caches.get(data);
  if (!cache) {
    caches.set(data, (cache = new Map()));
    knownAdapters.add(data);
  }
  let entry = cache.get(targetCollectionId);
  if (!entry) cache.set(targetCollectionId, (entry = { index: null, pending: null, stale: false, loadedAt: 0 }));
  return entry;
}

/** Whether any collection stores references to `collectionId`. */
export function isReferencedCollection(collectionId: string): boolean {
  return referencingFields(collectionId).length > 0;
}

/** The fields (on this collection) that other records point at, e.g. an author's `slug`. */
export function referencedValueFields(collectionId: string): string[] {
  return [...new Set(referencingFields(collectionId).map((reference) => reference.valueField))];
}

/** Loads (or refreshes, when stale) who references `targetCollectionId`. Resolves once settled. */
export function loadReferenceUses(data: CmsDataAdapter, targetCollectionId: string): Promise<void> {
  const references = referencingFields(targetCollectionId);
  const entry = entryFor(data, targetCollectionId);
  if (references.length === 0) {
    entry.index ??= new Map();
    return Promise.resolve();
  }
  if (entry.pending) return entry.pending;
  if (entry.index && Date.now() - entry.loadedAt < FRESH_MS) return Promise.resolve();

  entry.stale = false;
  const sources = [...new Map(references.map((reference) => [reference.collection.id, reference.collection])).values()];
  entry.pending = Promise.all(sources.map(async (collection) => [collection.id, (await data.listRecords(collection.id)).records] as const))
    .then((loaded) => {
      const recordsOf = new Map(loaded);
      const index: Index = new Map();
      for (const { collection, field, valueField } of references) {
        for (const record of recordsOf.get(collection.id) ?? []) {
          // Working values and the live snapshot both point somewhere.
          for (const stored of new Set([record.values[field.key], record.liveValues?.[field.key]])) {
            const value = String(stored ?? "");
            if (!value) continue;
            const key = keyOf(valueField, value);
            const uses = index.get(key) ?? [];
            if (!uses.some((use) => use.id === record.id && use.collectionId === collection.id)) {
              uses.push({
                collectionId: collection.id,
                collectionLabel: collection.label,
                id: record.id,
                title: String((collection.titleField ? record.values[collection.titleField] : "") || "Untitled")
              });
            }
            index.set(key, uses);
          }
        }
      }
      entry.index = index;
      entry.loadedAt = entry.stale ? 0 : Date.now();
    })
    .catch(() => {
      // Unknown stays unknown (null): callers treat it conservatively.
    })
    .finally(() => {
      entry.pending = null;
      if (entry.stale) void loadReferenceUses(data, targetCollectionId);
      listeners.forEach((listener) => listener());
    });
  return entry.pending;
}

/**
 * The records pointing at `value` of `targetCollectionId`'s `valueField`:
 * `[]` when none, `null` while not known yet (not loaded, or the load failed).
 */
export function referenceUsesOf(data: CmsDataAdapter, targetCollectionId: string, valueField: string, value: unknown): ReferenceUse[] | null {
  const stored = String(value ?? "");
  if (!stored) return [];
  if (!referencedValueFields(targetCollectionId).includes(valueField)) return [];
  const index = caches.get(data)?.get(targetCollectionId)?.index;
  if (!index) return null;
  return index.get(keyOf(valueField, stored)) ?? [];
}

/** Every use of a record: its current values and its live snapshot, per referenced field. */
export function recordReferenceUses(
  data: CmsDataAdapter,
  targetCollectionId: string,
  record: { values: Record<string, unknown>; liveValues?: Record<string, unknown> | null }
): ReferenceUse[] | null {
  const all: ReferenceUse[] = [];
  for (const valueField of referencedValueFields(targetCollectionId)) {
    for (const value of new Set([record.values[valueField], record.liveValues?.[valueField]])) {
      const uses = referenceUsesOf(data, targetCollectionId, valueField, value);
      if (uses === null) return null;
      for (const use of uses) if (!all.some((item) => item.id === use.id && item.collectionId === use.collectionId)) all.push(use);
    }
  }
  return all;
}

/** Re-reads one target's index now (e.g. the API just named uses the cache did not know). */
export function reloadReferenceUses(data: CmsDataAdapter, targetCollectionId: string): Promise<void> {
  const entry = entryFor(data, targetCollectionId);
  entry.loadedAt = 0;
  if (entry.pending) {
    entry.stale = true;
    return entry.pending;
  }
  return loadReferenceUses(data, targetCollectionId);
}

/** After a write to `sourceCollectionId`: indexes built from it are stale. */
export function invalidateReferenceUses(sourceCollectionId: string) {
  for (const data of knownAdapters) {
    for (const [targetCollectionId, entry] of caches.get(data) ?? []) {
      if (!referencingFields(targetCollectionId).some((reference) => reference.collection.id === sourceCollectionId)) continue;
      entry.loadedAt = 0;
      if (entry.pending) entry.stale = true;
      else if (entry.index) void loadReferenceUses(data, targetCollectionId);
    }
  }
}

/** Notified whenever an index settles. */
export function subscribeReferenceUses(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * "4 articles" / "2 articles and 1 product review": the uses counted per
 * collection, in the words of each collection's label.
 */
export function describeReferenceCount(uses: ReferenceUse[]): string {
  const counts = new Map<string, number>();
  for (const use of uses) counts.set(use.collectionLabel, (counts.get(use.collectionLabel) ?? 0) + 1);
  const parts = [...counts].map(([label, count]) => `${count} ${count === 1 ? singular(label) : label.toLowerCase()}`);
  return parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

function singular(label: string): string {
  const lower = label.toLowerCase();
  return lower.endsWith("ies") ? `${lower.slice(0, -3)}y` : lower.endsWith("s") ? lower.slice(0, -1) : lower;
}

/**
 * The delete-confirmation line for a record others point at:
 * "Used by 3 articles — their author will show as unavailable." `null` when unused.
 */
export function describeDeleteImpact(targetCollectionId: string, uses: ReadonlyArray<ReferenceUse & { fieldLabel?: string }>): string | null {
  if (uses.length === 0) return null;
  const labels = [
    ...new Set([
      ...referencingFields(targetCollectionId)
        .filter((reference) => uses.some((use) => !use.fieldLabel && use.collectionId === reference.collection.id))
        .map((reference) => reference.field.label.toLowerCase()),
      // A typed link names its own fields.
      ...uses.flatMap((use) => use.fieldLabel?.toLowerCase().split(", ") ?? [])
    ])
  ];
  const what = labels.length === 1 ? `their ${labels[0]}` : labels.length === 2 ? `their ${labels.join(" and ")}` : "those references";
  return `Used by ${describeReferenceCount([...uses])} — ${what} will show as unavailable.`;
}
