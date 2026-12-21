import type { ReferenceUse } from "@three-acts/authoring/cms";
import type { CmsCollectionSummary, CmsRecord, CmsRecordValue, JournalRebuildFailure } from "../cms/types";
import { queryRecords, type RecordFieldFilter, type ReferenceLabelResolver, type RecordSort, type RecordStatusFilter } from "../lib/record-query";
import type { CollectionGroup } from "../components/workspace/collection-sidebar";
import { memoizeOne } from "./store";
import type { AutosaveSnapshot } from "./autosave-queue";
import type { ArticlePage } from "./article-pages";
import { idleAutosave } from "./autosave-queue";

/** Confirm completed actions, or direct editors to recover a partial journal withdrawal. */
export type WorkspaceNotice = string | { title: string; description: string } | { journalRebuildFailures: JournalRebuildFailure[] } | { inboxAccessChanged: true };

/** Collection registry summaries (counts, queued counts) and which one is open. */

export type FieldError = { field: string; message: string };

/**
 * The one empty field-error list. Every reset uses it, so a save or discard
 * never hands the editor's field list a new (equal) array to re-render for.
 */
export const NO_FIELD_ERRORS: readonly FieldError[] = Object.freeze([]);

export type CollectionsState = {
  items: CmsCollectionSummary[];
  activeId: string;
  isLoading: boolean;
  /** The initial registry read failed. Keep its retry available until a confirmed read. */
  loadError?: string;
  /** The inbox was open when the session locked. No visitor data is retained. */
  inboxSuspended?: "checking" | "failed";
};

/** The active collection's record list: query, multi-selection and bulk UI. */
export type RecordListState = {
  articlePage?: ArticlePage;
  records: CmsRecord[];
  isLoading: boolean;
  search: string;
  status: RecordStatusFilter;
  sort: RecordSort;
  /** A panel's narrower view of the collection (Forms: one form's submissions). */
  fieldFilter: RecordFieldFilter | null;
  selectionMode: boolean;
  selectedIds: Set<string>;
  isImportOpen: boolean;
  /** Bumped when reference labels load, so searches by a reference's name re-run. */
  labelsVersion: number;
  /** A refused bulk status change: which records failed and why, and which could go ahead. */
  bulkIssue: BulkIssue | null;
};

export type BulkIssue = {
  status: "queued_to_publish" | "draft" | "not_published";
  message: string;
  records: Array<{ id: string; title: string; message: string; fields?: FieldError[] }>;
  /** Selected records the refusal did not name: "Queue the M others" sends only these. */
  otherIds: string[];
};

/**
 * The open record. `draft`/`lastSaved` are raw, async-driven state: whatever
 * was last fetched/created/saved, whether or not it still matches
 * `selectedId`. Read them through `selectDraftRecord`/`selectLastSavedRecord`,
 * which return null while the raw state belongs to a different record, so a
 * record switch can never flash (or accept edits into) the previous one.
 */
/**
 * A refused or failed status action (queue, move to draft, unpublish). The
 * content itself is saved; only the status change did not happen. Kept apart
 * from `saveIssue` so the save state keeps saying "Saved", and never retried:
 * a status change always needs a fresh, deliberate click.
 */
export type StatusIssue = {
  action: "queued_to_publish" | "draft" | "not_published";
  message: string;
  /**
   * Every field the API named (validation `details.fields`), in order, each
   * with its own message. A field drops out as soon as it is edited; when the
   * last one goes the issue clears (it is not re-validated, just not stale).
   */
  fields: Array<{ field: string; message: string }>;
};

export type RecordSessionState = {
  selectedId: string | null;
  draft: CmsRecord | null;
  /** The last snapshot known to be saved on the server; never mutated by edits. */
  lastSaved: CmsRecord | null;
  isSaving: boolean;
  saveIssue: string | null;
  hasConflict: boolean;
  statusIssue: StatusIssue | null;
  /** What kind of save problem `saveIssue` is: a refusal (fix a field; no retry), a failure (retried), or a conflict. */
  saveIssueKind: "invalid" | "failed" | "conflict" | "missing" | "session" | null;
  /** Fields a refused plain save named (e.g. a duplicate slug), shown inline; each drops out once edited. */
  fieldErrors: readonly FieldError[];
  uploadingField: string | null;
  /** The selected record could not be fetched; shown with Retry instead of an endless "Loading record…". */
  loadError: string | null;
  /**
   * Records (in other collections) pointing at this record's saved values —
   * e.g. articles using an author's slug. `[]` when none or nothing can point
   * here; `null` while not known yet.
   */
  referenceUses: ReferenceUse[] | null;
  /** Bumped by Retry to fetch the selected record again. */
  loadAttempt: number;
  autosave: AutosaveSnapshot;
};

export type WorkspaceState = {
  collections: CollectionsState;
  list: RecordListState;
  session: RecordSessionState;
  /** Last unexpected failure, surfaced once as a toast then cleared. */
  error: string | null;
  /** Last completed action worth confirming ("Deleted “…”", "Exported 2 articles"), surfaced once as a toast. */
  notice: WorkspaceNotice | null;
};

export const initialSessionState: RecordSessionState = {
  selectedId: null,
  draft: null,
  lastSaved: null,
  isSaving: false,
  saveIssue: null,
  hasConflict: false,
  statusIssue: null,
  saveIssueKind: null,
  fieldErrors: NO_FIELD_ERRORS,
  uploadingField: null,
  loadError: null,
  referenceUses: null,
  loadAttempt: 0,
  autosave: idleAutosave
};

export function createInitialState(): WorkspaceState {
  return {
    collections: { items: [], activeId: "", isLoading: true },
    list: {
      records: [],
      isLoading: false,
      search: "",
      status: "all",
      fieldFilter: null,
      sort: "modified-desc",
      selectionMode: false,
      selectedIds: new Set(),
      isImportOpen: false,
      labelsVersion: 0,
      bulkIssue: null
    },
    session: initialSessionState,
    error: null,
    notice: null
  };
}

/** Shallow-compares two records' editable surface (field values). */
export function areValuesEqual(a: Record<string, CmsRecordValue>, b: Record<string, CmsRecordValue>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);

  for (const key of keys) {
    if ((a[key] ?? null) !== (b[key] ?? null)) {
      return false;
    }
  }

  return true;
}

/**
 * Whether working values differ from the live snapshot, using the server's
 * own comparison (missing, null and "" are the same empty value), so the
 * editor's "live site unchanged" copy agrees with the status the API derives.
 */
export function differsFromLive(record: CmsRecord): boolean {
  const live = record.liveValues;
  if (!live) return false;
  const keys = new Set([...Object.keys(record.values), ...Object.keys(live)]);
  for (const key of keys) {
    if ((record.values[key] ?? "") !== (live[key] ?? "")) return true;
  }
  return false;
}

export function updateSlice<K extends keyof WorkspaceState>(state: WorkspaceState, key: K, patch: Partial<WorkspaceState[K]>): WorkspaceState {
  return { ...state, [key]: { ...(state[key] as object), ...patch } };
}

/**
 * Per-store derived selectors. Each is memoized on its inputs so components
 * that select a derivation (the filtered list, the groups) keep a stable
 * reference until something it depends on actually changes.
 */
export function createSelectors(resolveReference?: ReferenceLabelResolver) {
  const activeCollection = memoizeOne((items: CmsCollectionSummary[], activeId: string) =>
    items.find((collection) => collection.id === activeId)
  );

  const filteredRecords = memoizeOne(
    // `labelsVersion` is an input only so the result refreshes when reference labels arrive.
    (collection: CmsCollectionSummary | undefined, records: CmsRecord[], search: string, status: RecordStatusFilter, sort: RecordSort, field: RecordFieldFilter | null, labelsVersion: number) => {
      void labelsVersion;
      return collection ? queryRecords(collection, records, { search, status, sort, field }, resolveReference) : [];
    }
  );

  // Settings collections get their own workspace tab and screen, so they
  // stay out of the regular Collections groups.
  const groups = memoizeOne((items: CmsCollectionSummary[]) =>
    items.reduce<CollectionGroup[]>((acc, collection) => {
      if (collection.settingsView) return acc;
      const groupName = collection.group ?? "Collections";
      const group = acc.find((item) => item.group === groupName);
      if (group) group.collections.push(collection);
      else acc.push({ group: groupName, collections: [collection] });
      return acc;
    }, [])
  );

  const settingsCollections = memoizeOne((items: CmsCollectionSummary[]) => items.filter((collection) => collection.settingsView));

  const selectedRecords = memoizeOne((records: CmsRecord[], selectedIds: Set<string>) => records.filter((record) => selectedIds.has(record.id)));

  return {
    /** Raw memoized derivations, for composing views without a full state. */
    of: { activeCollection, groups, settingsCollections },
    activeCollection: (state: WorkspaceState) => activeCollection(state.collections.items, state.collections.activeId),
    filteredRecords: (state: WorkspaceState) => {
      if (state.list.articlePage) return state.list.records;
      const { records, search, status, sort, fieldFilter, labelsVersion } = state.list;
      return filteredRecords(activeCollection(state.collections.items, state.collections.activeId), records, search, status, sort, fieldFilter, labelsVersion);
    },
    groups: (state: WorkspaceState) => groups(state.collections.items),
    settingsCollections: (state: WorkspaceState) => settingsCollections(state.collections.items),
    /** Ticked records that are still visible under the current query. */
    selectedRecords(this: void, state: WorkspaceState) {
      if (state.list.articlePage) return selectedRecords(state.list.articlePage.checked, state.list.selectedIds);
      const { records, search, status, sort, fieldFilter, selectedIds, labelsVersion } = state.list;
      const visible = filteredRecords(activeCollection(state.collections.items, state.collections.activeId), records, search, status, sort, fieldFilter, labelsVersion);
      return selectedRecords(visible, selectedIds);
    },
    // Drives the top bar's "Publish site" count across the whole registry.
    queuedCount: (state: WorkspaceState) => state.collections.items.reduce((sum, collection) => sum + collection.queuedCount, 0)
  };
}

export type WorkspaceSelectors = ReturnType<typeof createSelectors>;

export function selectDraftRecord(state: WorkspaceState): CmsRecord | null {
  const { draft, selectedId } = state.session;
  return draft && draft.id === selectedId ? draft : null;
}

export function selectLastSavedRecord(state: WorkspaceState): CmsRecord | null {
  const { lastSaved, selectedId } = state.session;
  return lastSaved && lastSaved.id === selectedId ? lastSaved : null;
}

export function selectIsDirty(state: WorkspaceState): boolean {
  const draft = selectDraftRecord(state);
  const lastSaved = selectLastSavedRecord(state);
  if (!draft || !lastSaved || draft.id !== lastSaved.id) return false;
  if (draft.publishStatus !== lastSaved.publishStatus) return true;
  return !areValuesEqual(draft.values, lastSaved.values);
}
