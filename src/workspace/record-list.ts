import { describeCmsError } from "../cms/errors";
import type { CmsRecord, CmsRecordValue, PublishStatus } from "../cms/types";
import { isCmsError } from "../cms/types";
import { recordNoun } from "../lib/format";
import { getRecordTitle, hasPublishWorkflow } from "../lib/records";
import { exportRecords } from "../lib/export-records";
import { mergeRecordResponse } from "../lib/merge-record-response";
import { invalidateReferenceLabels } from "../hooks/use-reference-labels";
import { invalidateReferenceUses } from "../lib/reference-uses";
import type { RecordFieldFilter, RecordSort, RecordStatusFilter } from "../lib/record-query";
import type { RecordSession, WorkspaceDeps } from "./record-session";
import { areValuesEqual, selectDraftRecord, selectIsDirty, type RecordListState } from "./state";

export type RecordListActions = {
  /** Fetches the collection's records. Returns a cancel function. */
  load: (collectionId: string) => () => void;
  setSearch: (search: string) => void;
  setStatus: (status: RecordStatusFilter) => void;
  setSort: (sort: RecordSort) => void;
  /** A panel's narrower view (one form's submissions); null shows every record. Leaves selection mode. */
  setFieldFilter: (filter: RecordFieldFilter | null) => void;
  /** Clears search and status filter (the no-results recovery). */
  resetView: () => void;
  toggleSelectionMode: () => void;
  toggleSelected: (recordId: string) => void;
  toggleSelectAll: (selected: boolean) => void;
  setImportOpen: (open: boolean) => void;
  deleteRecords: (ids: string[]) => Promise<void>;
  importRecords: (rows: Array<Record<string, CmsRecordValue>>, options?: ListImportOptions) => Promise<void>;
  exportRecords: (records: CmsRecord[]) => void;
  updateStatus: (status: Exclude<PublishStatus, "published">, ids?: string[]) => Promise<void>;
  dismissBulkIssue: () => void;
  /** Re-reads records and the open record (if clean) after a publish changed statuses server-side. */
  refresh: () => Promise<void>;
};

/**
 * `onExisting: "skip"` leaves out rows whose unique values are taken (see
 * ImportRecordsBody). `notice` words the toast once it's done, from the
 * number imported and the number skipped.
 */
/** An import that failed. `refused`: the API turned it down, so nothing was saved. */
export class ImportFailedError extends Error {
  constructor(message: string, readonly refused: boolean) {
    super(message);
  }
}

/** The API answered and refused: nothing from the request was saved. */
function isImportRefusal(error: unknown): boolean {
  return isCmsError(error) && error.code !== "unavailable" && error.code !== "unknown";
}

export type ListImportOptions = {
  onExisting?: "skip";
  /** Fetch image links into Assets (see ImportRecordsOptions). */
  downloadImages?: boolean;
  notice?: (imported: number, skipped: number) => { title: string; description: string };
};

/** Store updaters the record session also uses (create/duplicate/save keep the list in step). */
export type RecordListWriter = {
  setRecords: (collectionId: string, records: CmsRecord[]) => void;
  replaceRecord: (collectionId: string, record: CmsRecord) => void;
};

export function createRecordListWriter({ store }: Pick<WorkspaceDeps, "store">): RecordListWriter {
  return {
    setRecords(collectionId, records) {
      if (store.get().collections.activeId !== collectionId) return;
      store.set((state) => ({ ...state, list: { ...state.list, records } }));
    },
    replaceRecord(collectionId, saved) {
      if (store.get().collections.activeId !== collectionId) return;
      store.set((state) => ({ ...state, list: { ...state.list, records: state.list.records.map((record) => (record.id === saved.id ? saved : record)) } }));
    }
  };
}

export function createRecordList(deps: WorkspaceDeps, session: RecordSession, writer: RecordListWriter): RecordListActions {
  const { store, data, selectors, setError, setNotice, refreshCollections } = deps;
  const noun = (count: number) => recordNoun(activeCollection() ?? { id: "", label: "records" }, count);
  const setList = (patch: Partial<RecordListState> | ((list: RecordListState) => Partial<RecordListState>)) =>
    store.set((state) => ({ ...state, list: { ...state.list, ...(typeof patch === "function" ? patch(state.list) : patch) } }));
  const activeCollection = () => selectors.activeCollection(store.get());

  const actions: RecordListActions = {
    load(collectionId) {
      let active = true;
      data
        .listRecords(collectionId)
        .then(({ records }) => {
          if (active) setList({ records });
        })
        .catch((error) => {
          if (active) setError(describeCmsError(error));
        })
        .finally(() => {
          if (active) setList({ isLoading: false });
        });
      return () => {
        active = false;
      };
    },

    setSearch: (search) => setList({ search }),
    setStatus: (status) => setList({ status }),
    setSort: (sort) => setList({ sort }),
    setFieldFilter: (fieldFilter) => setList({ fieldFilter, selectionMode: false, selectedIds: new Set() }),
    resetView: () => setList({ search: "", status: "all" }),

    toggleSelectionMode: () => setList((list) => ({ selectionMode: !list.selectionMode, selectedIds: new Set() })),

    toggleSelected(recordId) {
      setList((list) => {
        const next = new Set(list.selectedIds);
        if (next.has(recordId)) next.delete(recordId);
        else next.add(recordId);
        return { selectedIds: next };
      });
    },

    toggleSelectAll(selected) {
      const visible = selectors.filteredRecords(store.get());
      setList({ selectedIds: selected ? new Set(visible.map((record) => record.id)) : new Set() });
    },

    setImportOpen: (isImportOpen) => setList({ isImportOpen }),

    async deleteRecords(ids) {
      const collection = activeCollection();
      if (!collection || ids.length === 0) return;
      const collectionId = collection.id;
      setError(null);
      const before = store.get();
      const titles = new Map(before.list.records.map((record) => [record.id, getRecordTitle(collection, record)] as const));
      // The row to land on afterwards: the next remaining one in view, else the previous.
      const visible = selectors.filteredRecords(before);
      const deletedSet = new Set(ids);
      const firstIndex = visible.findIndex((record) => deletedSet.has(record.id));
      const neighbour = firstIndex < 0 ? null : (visible.slice(firstIndex).find((record) => !deletedSet.has(record.id)) ?? [...visible.slice(0, firstIndex)].reverse().find((record) => !deletedSet.has(record.id)) ?? null);

      // Settle every delete before touching state: one failed delete must not
      // stop the rest from running, or leave the list/sidebar count stale.
      const results = await Promise.allSettled(ids.map((id) => data.deleteRecord(collectionId, id)));
      const failedCount = results.filter((result) => result.status === "rejected").length;
      if (failedCount < ids.length) {
        invalidateReferenceLabels(collectionId);
        invalidateReferenceUses(collectionId);
      }

      try {
        const { records } = await data.listRecords(collectionId);
        writer.setRecords(collectionId, records);
        await refreshCollections();
      } catch (error) {
        setError(describeCmsError(error));
        return;
      }

      if (!session.meta.isCurrentCollection(collectionId)) return;

      setList((list) => {
        const next = new Set(list.selectedIds);
        for (const id of ids) next.delete(id);
        return { selectedIds: next };
      });

      const openId = store.get().session.selectedId;
      if (openId && ids.includes(openId)) session.actions.reset();
      session.actions.setReturnFocus(neighbour?.id ?? null);

      const deletedCount = ids.length - failedCount;
      if (deletedCount > 0) setNotice(deletedCount === 1 && ids.length === 1 ? `Deleted “${titles.get(ids[0]) ?? "Untitled"}”` : `Deleted ${deletedCount} ${noun(deletedCount)}`);
      if (failedCount > 0) {
        setError(`Unable to delete ${failedCount} of ${ids.length} record${ids.length === 1 ? "" : "s"}.`);
      }
    },

    async importRecords(rows, options = {}) {
      const collection = activeCollection();
      if (!collection) return;
      const collectionId = collection.id;

      const refresh = async () => {
        invalidateReferenceLabels(collectionId);
        invalidateReferenceUses(collectionId);
        const { records } = await data.listRecords(collectionId);
        writer.setRecords(collectionId, records);
        await refreshCollections();
      };

      // A failure is thrown to the import screen, which shows it as a toast.
      let imported: CmsRecord[];
      try {
        const { onExisting, downloadImages } = options;
        imported = await data.importRecords(collectionId, rows, onExisting || downloadImages ? { onExisting, downloadImages } : undefined);
      } catch (error) {
        const refused = isImportRefusal(error);
        // Without an answer the rows may be saved, so the list shows what's there before anyone retries.
        if (!refused) await refresh().catch(() => undefined);
        throw new ImportFailedError(refused ? describeCmsError(error) : `${describeCmsError(error)} Some rows may have been imported. Check the list before trying again.`, refused);
      }

      // The import is saved from here on: a list that fails to reload catches up on its next load.
      await refresh().catch(() => undefined);
      setList({ isImportOpen: false });
      if (options.notice) {
        setNotice(options.notice(imported.length, rows.length - imported.length));
      } else if (imported.length > 0) {
        const draftNote = hasPublishWorkflow(collection) ? " — unpublished drafts" : "";
        setNotice(`Imported ${imported.length} ${noun(imported.length)}${draftNote}.`);
      }
    },

    exportRecords(records) {
      const collection = activeCollection();
      if (!collection) return;
      const fileName = exportRecords(collection, records);
      setNotice({ title: `Exported ${records.length} ${noun(records.length)}`, description: `${fileName} is in your downloads.` });
    },

    /** Bulk status override for the selection toolbar's "Update items" menu. */
    async updateStatus(status, ids = Array.from(store.get().list.selectedIds)) {
      const collection = activeCollection();
      if (!collection || ids.length === 0) return;
      setError(null);
      setList({ bulkIssue: null });

      try {
        const collectionId = collection.id;
        const updated = await data.setPublishStatus(collectionId, ids, status);
        const updatedById = new Map(updated.map((record) => [record.id, record] as const));
        if (session.meta.isCurrentCollection(collectionId)) {
          setList((list) => ({ records: list.records.map((record) => updatedById.get(record.id) ?? record) }));
        }
        await refreshCollections();
      } catch (error) {
        // A refused batch names its records (`details.records`): show which and
        // why, and offer to go ahead with the others. Nothing changed.
        const named = isCmsError(error) && error.code === "validation" ? (error.details as { records?: unknown } | undefined)?.records : undefined;
        if (isCmsError(error) && error.code === "validation") {
          const titles = new Map(store.get().list.records.map((record) => [record.id, getRecordTitle(collection, record)] as const));
          const records = Array.isArray(named)
            ? named
                .filter((item): item is { id: string; title?: unknown; message?: unknown; fields?: unknown } => Boolean(item) && typeof (item as { id?: unknown }).id === "string")
                .map((item) => {
                  const fields = Array.isArray(item.fields)
                    ? item.fields.flatMap((field) => {
                        if (!field || typeof field !== "object") return [];
                        const issue = field as { field?: unknown; message?: unknown };
                        return typeof issue.field === "string" && typeof issue.message === "string" ? [{ field: issue.field, message: issue.message }] : [];
                      })
                    : [];
                  return {
                    id: item.id,
                    title: typeof item.title === "string" && item.title ? item.title : (titles.get(item.id) ?? "Untitled"),
                    message: typeof item.message === "string" ? item.message : "",
                    ...(fields.length ? { fields } : {})
                  };
                })
            : [];
          const failing = new Set(records.map((record) => record.id));
          setList({ bulkIssue: { status, message: describeCmsError(error), records, otherIds: records.length ? ids.filter((id) => !failing.has(id)) : [] } });
        } else {
          setError(describeCmsError(error));
        }
      }
    },

    dismissBulkIssue: () => setList({ bulkIssue: null }),

    async refresh() {
      const collection = activeCollection();
      if (!collection) return;
      const collectionId = collection.id;
      const startState = store.get();
      const draftAtStart = selectDraftRecord(startState);
      const lastSavedAtStart = startState.session.lastSaved;
      const selectedId = startState.session.selectedId;
      const dirtyAtStart = selectIsDirty(startState);
      try {
        const { records, total } = await data.listRecords(collectionId);
        if (!session.meta.isCurrentCollection(collectionId)) return;
        store.set((state) => ({
          ...state,
          list: { ...state.list, records },
          collections: { ...state.collections, items: state.collections.items.map((item) => (item.id === collectionId ? { ...item, count: total } : item)) }
        }));

        if (selectedId) {
          const record = await data.getRecord(collectionId, selectedId);
          if (!session.meta.isCurrentRecord(collectionId, record.id)) return;
          // A save (autosave) that landed meanwhile is newer than this read:
          // adopting the read would regress the baseline and fake a conflict.
          const current = store.get().session;
          if (current.lastSaved !== lastSavedAtStart) return;
          if (!dirtyAtStart) {
            store.set((state) => ({
              ...state,
              session: {
                ...state.session,
                draft: state.session.draft?.id === record.id && draftAtStart ? mergeRecordResponse(draftAtStart, state.session.draft, record) : state.session.draft,
                lastSaved: state.session.lastSaved?.id === record.id ? record : state.session.lastSaved
              }
            }));
          } else if (!current.isSaving && current.lastSaved?.id === record.id && areValuesEqual(current.lastSaved.values, record.values)) {
            // Unsaved edits on a record whose stored content is still what we
            // last saved — only its status, timestamp or live snapshot moved
            // (e.g. our own Publish site). Rebase: adopt the server copy as the
            // baseline with the edits on top, so the next save is not refused
            // as a conflict. A real concurrent edit (different values) is left
            // for the save to report.
            store.set((state) => {
              const { draft, lastSaved } = state.session;
              if (!draft || !lastSaved || lastSaved !== current.lastSaved || draft.id !== record.id) return state;
              return { ...state, session: { ...state.session, draft: mergeRecordResponse(lastSaved, draft, record), lastSaved: record } };
            });
          }
        }
      } catch (error) {
        setError(describeCmsError(error));
      }
    }
  };

  return actions;
}
