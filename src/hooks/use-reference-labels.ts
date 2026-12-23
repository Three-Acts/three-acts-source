import { useEffect, useMemo, useState } from "react";
import { useCmsBackend } from "../cms/backend-context";
import type { CmsBackend, CmsCollection, CmsRecordValue } from "../cms/types";
import { useWorkspace } from "../workspace";
import { buildReferenceLabelIndex, referenceColumns, resolveReferenceLabel, type ReferenceLabelIndex, type ResolvedReference } from "../lib/reference-labels";

type Entry = {
  index: ReferenceLabelIndex | null;
  loadedAt: number;
  pending: Promise<void> | null;
  failed: boolean;
  /** Invalidated while a load was in flight: that load may predate the write, so reload once it settles. */
  stale: boolean;
  /** The target's title field, once known: a write elsewhere cannot change a label. */
  labelField: string | null;
};

// Per-backend (so a sign-out/mock swap never leaks labels) and per target collection and value field.
const caches = new WeakMap<CmsBackend, Map<string, Entry>>();
// WeakMaps cannot be iterated; invalidation walks the backends seen so far.
const knownBackends = new Set<CmsBackend>();
const listeners = new Set<() => void>();

/** Cached entries are served immediately and refreshed at most this often, so a newly created author is not "missing" for the whole session. */
const FRESH_MS = 15_000;

function entryFor(backend: CmsBackend, key: string): Entry {
  let cache = caches.get(backend);
  if (!cache) {
    caches.set(backend, (cache = new Map()));
    knownBackends.add(backend);
  }
  let entry = cache.get(key);
  if (!entry) cache.set(key, (entry = { index: null, loadedAt: 0, pending: null, failed: false, stale: false, labelField: null }));
  return entry;
}

/**
 * Loads (or refreshes, when stale) the labels of one target collection and value
 * field. `known` is the collections the workspace holds, so they aren't fetched again.
 */
export function loadReferenceLabels(backend: CmsBackend, collectionId: string, valueField: string, known: readonly CmsCollection[] = []) {
  const entry = entryFor(backend, `${collectionId}:${valueField}`);
  if (entry.pending || (entry.index && Date.now() - entry.loadedAt < FRESH_MS)) return;

  entry.stale = false;
  const held = known.find((collection) => collection.id === collectionId);
  entry.pending = Promise.all([held ? [held] : backend.data.listCollections(), backend.data.listRecords(collectionId)])
    .then(([collections, { records }]) => {
      const target = collections.find((collection) => collection.id === collectionId);
      if (!target) throw new Error("unavailable");
      entry.index = buildReferenceLabelIndex(target, records, valueField);
      entry.labelField = target.titleField ?? "name";
      entry.failed = false;
      // Read before an invalidation that arrived meanwhile: usable, but not fresh.
      entry.loadedAt = entry.stale ? 0 : Date.now();
    })
    .catch(() => { entry.failed = true; })
    .finally(() => {
      entry.pending = null;
      if (entry.stale) loadReferenceLabels(backend, collectionId, valueField, known);
      listeners.forEach((listener) => listener());
    });
}

/**
 * The cached label for one reference value, or null while unknown (not
 * loaded yet, or no such target). Synchronous: used by the record search so a
 * table can be searched by the names it shows.
 */
export function referenceLabelFor(backend: CmsBackend, collectionId: string, valueField: string, value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  return caches.get(backend)?.get(`${collectionId}:${valueField}`)?.index?.get(String(value)) ?? null;
}

/** Notified whenever any label load settles (so searches can re-run with the new names). */
export function subscribeReferenceLabels(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

type ValuesChange = { before: Record<string, CmsRecordValue>; after: Record<string, CmsRecordValue> };

/** Whether a saved change can alter this entry's labels (its title or value field moved). */
function changesLabels(entry: Entry, valueField: string, change: ValuesChange): boolean {
  if (entry.labelField === null) return true;
  return [entry.labelField, valueField].some((key) => (change.before[key] ?? null) !== (change.after[key] ?? null));
}

/**
 * Marks cached labels stale after a write: for one target collection, or for
 * every collection when omitted. With `change` (a saved record's values before
 * and after) only labels whose title or value field changed are touched, so
 * an ordinary autosave refetches nothing. Mounted tables reload them at once
 * and keep showing the cached labels until the reload settles; a load already
 * in flight is followed by a fresh one.
 */
export function invalidateReferenceLabels(collectionId?: string, change?: ValuesChange) {
  for (const backend of knownBackends) {
    for (const [key, entry] of caches.get(backend) ?? []) {
      const [target, valueField] = key.split(":");
      if (collectionId && target !== collectionId) continue;
      if (change && !changesLabels(entry, valueField, change)) continue;
      entry.loadedAt = 0;
      if (entry.pending) entry.stale = true;
      else if (listeners.size) loadReferenceLabels(backend, target, valueField);
    }
  }
}

export type ReferenceLabels = {
  /** Reference column key -> label index; absent while loading or after a failed load. */
  indexes: ReadonlyMap<string, ReferenceLabelIndex>;
  /** Reference column keys whose target is still loading for the first time. */
  loading: ReadonlySet<string>;
  /** Every reference column key, so renderers know which cells to resolve. */
  columns: ReadonlySet<string>;
};

/**
 * Titles for the reference columns of a table. Each referenced target
 * collection is loaded once and shared by every table using it; revisiting a
 * table shows cached labels at once and refreshes quietly.
 */
export function useReferenceLabels(collection: Parameters<typeof referenceColumns>[0]): ReferenceLabels {
  const backend = useCmsBackend();
  const { store } = useWorkspace();
  const [version, setVersion] = useState(0);
  const targets = useMemo(() => referenceColumns(collection), [collection]);

  useEffect(() => {
    const listener = () => setVersion((current) => current + 1);
    listeners.add(listener);
    for (const target of targets.values()) loadReferenceLabels(backend, target.collectionId, target.valueField, store.get().collections.items);
    return () => { listeners.delete(listener); };
  }, [backend, store, targets]);

  // `version` bumps whenever any load settles; cache entries are read fresh each time.
  return useMemo(() => {
    void version;
    const indexes = new Map<string, ReferenceLabelIndex>();
    const loading = new Set<string>();
    for (const [key, target] of targets) {
      const entry = entryFor(backend, `${target.collectionId}:${target.valueField}`);
      if (entry.index) indexes.set(key, entry.index);
      else if (!entry.failed) loading.add(key);
    }
    return { indexes, loading, columns: new Set(targets.keys()) };
  }, [backend, targets, version]);
}

/**
 * One reference value's title, from the same shared cache as the tables, for
 * a cell that shows a single reference. `raw` while loading or after a failed
 * load (show the stored value), `missing` once loaded without a match.
 */
export function useReferenceLabel(collectionId: string | undefined, valueField: string, value: unknown): ResolvedReference {
  const backend = useCmsBackend();
  const { store } = useWorkspace();
  const [, setVersion] = useState(0);

  useEffect(() => {
    if (!collectionId) return;
    const listener = () => setVersion((current) => current + 1);
    listeners.add(listener);
    loadReferenceLabels(backend, collectionId, valueField, store.get().collections.items);
    return () => { listeners.delete(listener); };
  }, [backend, store, collectionId, valueField]);

  const index = collectionId ? caches.get(backend)?.get(`${collectionId}:${valueField}`)?.index ?? undefined : undefined;
  return resolveReferenceLabel(index, value);
}
