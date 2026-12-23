import type { ReferenceUse } from "@three-acts/authoring/cms";
import { defaultValueForField, isReadOnlyField, parseMultipleValue, parseObjectValue, type CmsCollectionSummary, type CmsField, type CmsRecord, type CmsRecordValue, type JournalRebuildFailure } from "../cms/types";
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
  /** Why the records couldn't be read. Without them the list is unknown, not empty. */
  loadError: string | null;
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
  /**
   * The payment open in Orders. It has no order yet, so it isn't a record and
   * nothing about records (loading, saving, deleting) applies to it.
   */
  paymentId: string | null;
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
  paymentId: null,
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
      loadError: null,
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
 * A field's value in one form, so two copies of it can be compared. A blank
 * field is stored as its type's empty value (off, 0, no items), and is missing
 * altogether when the field was added after the copy was made. A date can carry
 * an offset or be in UTC. Lists and groups are compared by what their own
 * fields hold. The API compares the same way (`comparableFieldValue`).
 */
export function comparableValue(field: CmsField, value: CmsRecordValue | undefined): CmsRecordValue {
  try {
    if (field.cardinality === "multiple") {
      return JSON.stringify(parseMultipleValue(value).map((item) => comparableValue({ ...field, cardinality: "single" }, item)));
    }
    if (field.type === "object") {
      const item = parseObjectValue(value);
      return item ? JSON.stringify([item.id, ...field.fields.map((child) => comparableValue(child, item.values[child.key]))]) : "";
    }
  } catch {
    return value ?? ""; // Not a list or group any more, so compare it as stored.
  }
  if (value === undefined || value === null || value === "") return defaultValueForField(field);
  const time = field.type === "datetime" ? Date.parse(String(value)) : NaN;
  return Number.isNaN(time) ? value : time;
}

/**
 * Whether a record's working values differ from its live copy, so the editor
 * agrees with the status the API derives. A live value whose field has since
 * been removed is not a change.
 */
export function differsFromLive(record: CmsRecord, fields: readonly CmsField[]): boolean {
  const live = record.liveValues;
  if (!live) return false;
  const known = new Set(fields.map(({ key }) => key));
  return fields.some((field) => fieldDiffersFromLive(record, field)) ||
    Object.keys(record.values).some((key) => !known.has(key) && (record.values[key] ?? "") !== (live[key] ?? ""));
}

/** Whether an editor would call this one field changed. Nothing is on a record that has never been live. */
export function fieldDiffersFromLive(record: CmsRecord, field: CmsField): boolean {
  const live = record.liveValues;
  if (!live || record.values[field.key] === live[field.key]) return false;
  return comparableValue(field, record.values[field.key]) !== comparableValue(field, live[field.key]);
}

/**
 * Every value that goes back to live with one field. An article's redirect
 * choice is part of its Slug field: it is offered there, only while the slug
 * differs, and the API settles it from the slug.
 */
export function fieldValueKeys(collectionId: string, fieldKey: string): string[] {
  return collectionId === "articles" && fieldKey === "slug" ? ["slug", "previousSlugs"] : [fieldKey];
}

/**
 * The fields an editor has changed since the item was last published.
 * Read-only and calculated fields follow the site or another field, and an
 * article's redirect choice follows its slug, so none of them counts.
 */
export function changedFields(collection: Pick<CmsCollectionSummary, "id" | "fields">, record: CmsRecord): CmsField[] {
  return collection.fields.filter((field) => !isReadOnlyField(field) && !(collection.id === "articles" && field.key === "previousSlugs") && fieldDiffersFromLive(record, field));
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
