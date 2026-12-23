import { describeCmsError } from "../cms/errors";
import type { CmsRecord, CmsRecordValue, ImportRecordsOptions, JournalRebuildFailure, PublishStatus } from "../cms/types";
import { isCmsError } from "../cms/types";
import { recordNoun } from "../lib/format";
import { getRecordTitle, hasPublishWorkflow } from "../lib/records";
import { exportRecords } from "../lib/export-records";
import { canExportRecords } from "../components/forms/submissions";
import { inboxRefused, removeInbox, removeOperationalCollections, requiresOperator } from "./collections";
import { editorGeneration, isEditorLocked } from "../auth/editor-lock";
import { mergeRecordResponse } from "../lib/merge-record-response";
import { invalidateReferenceLabels } from "../hooks/use-reference-labels";
import { invalidateReferenceUses } from "../lib/reference-uses";
import type { RecordFieldFilter, RecordSort, RecordStatusFilter } from "../lib/record-query";
import type { RecordSession, WorkspaceDeps } from "./record-session";
import type { ArticlePages } from "./article-pages";
import { areValuesEqual, selectDraftRecord, selectIsDirty, type BulkIssue, type RecordListState } from "./state";

export type RecordListActions = {
  /** Fetches the collection's records. Returns a cancel function. */
  load: (collectionId: string) => () => void;
  /** Reads the open collection again after it couldn't be loaded. */
  retryLoad: () => void;
  loadPage: (offset: number) => void;
  reviewSelection: (expected: CmsRecord[], proceed: () => void) => void;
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
  deleteRecords: (ids: string[], groups?: string[][]) => Promise<void>;
  importRecords: (rows: Array<Record<string, CmsRecordValue>>, options?: ListImportOptions) => Promise<void>;
  checkRestore: (id: string, count: number) => Promise<{ found: number; refreshError?: string }>;
  exportRecords: (records: CmsRecord[], format?: "backup") => void;
  markSubmissionRead: (recordId: string) => Promise<void>;
  updateStatus: (status: Exclude<PublishStatus, "published">, ids?: string[]) => Promise<void>;
  retryBulkIssue: (issue: BulkIssue) => Promise<void>;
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
  restore?: ImportRecordsOptions["restore"];
  isCurrent?: () => boolean;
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

export function createRecordListWriter({ store }: Pick<WorkspaceDeps, "store">, pages?: ArticlePages): RecordListWriter {
  return {
    setRecords(collectionId, records) {
      if (store.get().collections.activeId !== collectionId) return;
      if (pages && store.get().list.articlePage) return void pages.refresh();
      store.set((state) => ({ ...state, list: { ...state.list, records, loadError: null } }));
    },
    replaceRecord(collectionId, saved) {
      if (store.get().collections.activeId !== collectionId) return;
      if (pages && store.get().list.articlePage) return void pages.refresh();
      store.set((state) => ({ ...state, list: { ...state.list, records: state.list.records.map((record) => (record.id === saved.id ? saved : record)) } }));
    }
  };
}

export function createRecordList(deps: WorkspaceDeps, session: RecordSession, writer: RecordListWriter, pages?: ArticlePages): RecordListActions {
  const { store, data, selectors, setError, setNotice, refreshCollections } = deps;
  const noun = (count: number) => recordNoun(activeCollection() ?? { id: "", label: "records" }, count);
  let statusAttempt = 0;
  let loadRequest = 0;
  const setList = (patch: Partial<RecordListState> | ((list: RecordListState) => Partial<RecordListState>)) =>
    store.set((state) => {
      const changes = typeof patch === "function" ? patch(state.list) : patch;
      return { ...state, list: { ...state.list, ...changes, ...(changes.selectedIds && { bulkIssue: null }) } };
    });
  const activeCollection = () => selectors.activeCollection(store.get());
  const refreshRowsAndCount = async (collectionId: string) => {
    const { records, total } = await data.listRecords(collectionId);
    if (!session.meta.isCurrentCollection(collectionId)) return;
    store.set((state) => ({
      ...state,
      list: { ...state.list, records, loadError: null },
      collections: { ...state.collections, items: state.collections.items.map((item) => (item.id === collectionId ? { ...item, count: total } : item)) }
    }));
  };
  const paging = () => store.get().list.articlePage ? pages : undefined;
  const reload = async (id: string) => {
    if (pages && id === "articles") return pages.refresh();
    writer.setRecords(id, (await data.listRecords(id)).records);
  };
  const changeQuery = (query: Partial<Pick<RecordListState, "search" | "status" | "sort">>) => {
    const pager = paging();
    if (pager) pager.change(query);
    else setList(query);
  };

  const actions: RecordListActions = {
    load(collectionId) {
      if (pages && collectionId === "articles") {
        void pages.read(0);
        return pages.cancel;
      }
      const request = ++loadRequest;
      const current = () => request === loadRequest;
      setList({ isLoading: true, loadError: null });
      data
        .listRecords(collectionId)
        .then(({ records }) => {
          if (current()) writer.setRecords(collectionId, records);
        })
        .catch((error) => {
          if (!current()) return;
          if (inboxRefused(collectionId, error)) return store.set(removeInbox);
          // Rows left from before would read as this collection's records.
          setList({
            records: [], loadError: describeCmsError(error) || "Check your connection and try again.",
            selectionMode: false, selectedIds: new Set(), isImportOpen: false
          });
        })
        .finally(() => {
          if (current()) setList({ isLoading: false });
        });
      return () => {
        if (current()) loadRequest += 1;
      };
    },

    retryLoad() {
      actions.load(store.get().collections.activeId);
    },

    loadPage: (offset) => void paging()?.read(offset),
    reviewSelection(expected, proceed) {
      const pager = paging();
      if (pager) void pager.reviewSelection(expected, proceed);
      else proceed();
    },
    setSearch: (search) => changeQuery({ search }),
    setStatus: (status) => changeQuery({ status }),
    setSort: (sort) => changeQuery({ sort }),
    setFieldFilter: (fieldFilter) => setList({ fieldFilter, selectionMode: false, selectedIds: new Set() }),
    resetView: () => changeQuery({ search: "", status: "all" }),

    toggleSelectionMode() {
      paging()?.select(new Set());
      setList((list) => ({ selectionMode: !list.selectionMode, selectedIds: new Set() }));
    },

    toggleSelected(recordId) {
      const next = new Set(store.get().list.selectedIds);
      if (next.has(recordId)) next.delete(recordId);
      else next.add(recordId);
      const pager = paging();
      if (pager) pager.select(next);
      else setList({ selectedIds: next });
    },

    toggleSelectAll(selected) {
      const visible = selectors.filteredRecords(store.get());
      const pager = paging();
      if (pager) {
        const ids = new Set(store.get().list.selectedIds);
        for (const record of visible) {
          if (selected) ids.add(record.id);
          else ids.delete(record.id);
        }
        return pager.select(ids);
      }
      setList({ selectedIds: selected ? new Set(visible.map((record) => record.id)) : new Set() });
    },

    setImportOpen: (isImportOpen) => setList({ isImportOpen }),

    async deleteRecords(ids, groups = [ids]) {
      const collection = activeCollection();
      if (!collection || !canExportRecords(collection) || ids.length === 0) return;
      const collectionId = collection.id;
      setError(null);
      const before = store.get();
      const titles = new Map([...(before.list.articlePage?.checked ?? []), ...before.list.records].map((record) => [record.id, getRecordTitle(collection, record)] as const));
      // The row to land on afterwards: the next remaining one in view, else the previous.
      const visible = selectors.filteredRecords(before);
      const requested = new Set(ids);
      const firstIndex = visible.findIndex((record) => requested.has(record.id));
      const neighbour = firstIndex < 0 ? null : (visible.slice(firstIndex).find((record) => !requested.has(record.id)) ?? [...visible.slice(0, firstIndex)].reverse().find((record) => !requested.has(record.id)) ?? null);

      // Peers in a group are independent. Later groups rely on these deletions succeeding.
      const deleted = new Set<string>();
      const failed = new Map<string, unknown>();
      const readers = new Map<string, JournalRebuildFailure>();
      const report = (sites: JournalRebuildFailure[]) => {
        for (const site of sites) readers.set(site.slug ?? site.name, site);
      };
      for (const group of groups) {
        const results = await Promise.allSettled(group.map((id) => data.deleteRecord(collectionId, id, report)));
        results.forEach((result, index) => {
          if (result.status === "rejected") failed.set(group[index], result.reason);
          else deleted.add(group[index]);
        });
        if (failed.size) break;
      }
      const failedCount = failed.size;
      const deletedCount = deleted.size;
      if (readers.size) setNotice({ journalRebuildFailures: [...readers.values()] });
      if (deletedCount) {
        invalidateReferenceLabels(collectionId);
        invalidateReferenceUses(collectionId);
      }

      if (!session.meta.isCurrentCollection(collectionId)) return;

      setList((list) => {
        const next = new Set(list.selectedIds);
        for (const id of deleted) next.delete(id);
        return { selectedIds: next, selectionMode: list.selectionMode && next.size > 0 };
      });

      const openId = store.get().session.selectedId;
      if (openId && deleted.has(openId)) session.actions.reset();
      if (deletedCount === ids.length) session.actions.setReturnFocus(neighbour?.id ?? null);

      if (deletedCount > 0 && !readers.size) setNotice(deletedCount === 1 && ids.length === 1 ? `Deleted “${titles.get(ids[0]) ?? "Untitled"}”` : `Deleted ${deletedCount} ${noun(deletedCount)}`);
      try {
        await reload(collectionId);
        await refreshCollections();
      } catch (error) {
        if (inboxRefused(collectionId, error)) return store.set(removeInbox);
        setError(describeCmsError(error));
      }
      const firstFailure = failed.entries().next().value;
      if (firstFailure) {
        const [failedId, reason] = firstFailure;
        const skipped = ids.length - deletedCount - failedCount;
        const subject = failedCount === 1 && skipped > 0
          ? `“${titles.get(failedId) ?? "Untitled"}”`
          : `${failedCount} of ${ids.length} record${ids.length === 1 ? "" : "s"}`;
        const detail = skipped > 0
          ? ` ${skipped} related deletion${skipped === 1 ? " was" : "s were"} not attempted because an earlier deletion failed.`
          : "";
        setError(`Unable to delete ${subject}. ${describeCmsError(reason)}${detail}`);
      }
    },

    async importRecords(rows, options = {}) {
      const collection = activeCollection();
      if (!collection) return;
      const collectionId = collection.id;

      const refresh = async () => {
        invalidateReferenceLabels(collectionId);
        invalidateReferenceUses(collectionId);
        await reload(collectionId);
        await refreshCollections();
      };

      // A failure is thrown to the import screen, which shows it as a toast.
      let imported: CmsRecord[];
      try {
        const { onExisting, downloadImages, restore } = options;
        imported = await data.importRecords(collectionId, rows, restore ? { restore } : onExisting || downloadImages ? { onExisting, downloadImages } : undefined);
      } catch (error) {
        if (inboxRefused(collectionId, error)) void refreshCollections();
        const refused = isImportRefusal(error);
        // Without an answer the rows may be saved, so the list shows what's there before anyone retries.
        if (!refused) await refresh().catch(() => undefined);
        throw new ImportFailedError(refused ? describeCmsError(error) : `${describeCmsError(error)} Some rows may have been imported. Check the list before trying again.`, refused);
      }

      // The import is saved from here on: a list that fails to reload catches up on its next load.
      await refresh().catch(() => undefined);
      if (!session.meta.isCurrentCollection(collectionId) || options.isCurrent?.() === false) return;
      setList({ isImportOpen: false });
      if (options.notice) {
        setNotice(options.notice(imported.length, rows.length - imported.length));
      } else if (imported.length > 0) {
        const draftNote = hasPublishWorkflow(collection) ? " — unpublished drafts" : "";
        setNotice(`Imported ${imported.length} ${noun(imported.length)}${draftNote}.`);
      }
    },

    async checkRestore(id, count) {
      const collectionId = "form-submissions";
      let found: number | undefined;
      try {
        const rows = await data.importRecords(collectionId, [], { restore: { id, count, checkOnly: true } });
        found = rows.length;
        // A failed response can also have taken down the first reload. Update
        // both the list and its sidebar count before returning to the inbox.
        if (found) await refreshRowsAndCount(collectionId);
        return { found };
      } catch (error) {
        if (inboxRefused(collectionId, error)) void refreshCollections();
        if (found === undefined) throw error;
        return { found, refreshError: describeCmsError(error) };
      }
    },

    async markSubmissionRead(recordId) {
      const id = "form-submissions";
      if (!data.markSubmissionRead || !session.meta.isCurrentRecord(id, recordId)) throw new Error("Submission unavailable");
      try {
        const saved = await data.markSubmissionRead(recordId);
        writer.replaceRecord(id, saved);
        void refreshCollections();
        if (!session.meta.isCurrentRecord(id, recordId)) return;
        store.set((state) => ({ ...state, session: { ...state.session, draft: saved, lastSaved: saved } }));
        setNotice("Marked as read for everyone");
      } catch (error) {
        if (inboxRefused(id, error)) store.set(removeInbox);
        throw error;
      }
    },

    exportRecords(records, format) {
      const collection = activeCollection();
      if (!collection || !canExportRecords(collection)) return;
      const download = (rows: CmsRecord[]) => {
        const fileName = exportRecords(collection, rows, format);
        setNotice({ title: `Exported ${rows.length} ${noun(rows.length)}`, description: `${fileName} is in your downloads.` });
      };
      const inbox = collection.id === "form-submissions";
      if (inbox || requiresOperator(collection.id)) {
        if (isEditorLocked()) return;
        const generation = editorGeneration();
        // Recheck export separately from read. A stale view never supplies
        // the download if a role or record changes while it is open.
        void data.listRecords(collection.id, { purpose: "export" }).then(({ records: current }) => {
          if (isEditorLocked() || generation !== editorGeneration()) return;
          if (!session.meta.isCurrentCollection(collection.id) || (inbox && activeCollection()?.submissionAccess !== "manage")) return;
          const byId = new Map(current.map((row) => [row.id, row]));
          const rows = records.flatMap(({ id }) => byId.get(id) ?? []);
          if (rows.length !== records.length) {
            setError(`A ${inbox ? "submission" : "record"} is no longer available. Review the updated list and export again.`);
            return void actions.refresh();
          }
          download(rows);
        }).catch((error) => {
          if (isEditorLocked() || generation !== editorGeneration()) return;
          if (inboxRefused(collection.id, error)) {
            // A manager may now be a reader. Check before removing a valid inbox.
            void refreshCollections().then(() => {
              if (generation !== editorGeneration() || isEditorLocked() || !session.meta.isCurrentCollection(collection.id)) return;
              if (activeCollection()?.submissionAccess !== "read") store.set(removeInbox);
              else setError("Only a site administrator can export submissions.");
            });
            return;
          }
          if (!inbox && isCmsError(error) && (error.code === "forbidden" || error.code === "unauthorized")) store.set(removeOperationalCollections);
          setError(describeCmsError(error));
        });
        return;
      }
      const pager = paging();
      if (!pager) return download(records);
      if (store.get().list.selectionMode) return void pager.reviewSelection(records, () => download(records));
      void pager.exportView(download);
    },

    /** Bulk status override for the selection toolbar's "Update items" menu. */
    async updateStatus(status, ids = Array.from(store.get().list.selectedIds)) {
      const collection = activeCollection();
      if (!collection || ids.length === 0) return;
      // This also covers the refused-batch toast's “Update the others” path.
      const pager = paging();
      if (pager) {
        const selection = store.get();
        if (ids.some((id) => !selection.list.selectedIds.has(id)) || !(await pager.reviewSelection(selectors.selectedRecords(selection)))) return;
      }
      const attempt = ++statusAttempt;
      const checkedAtStart = store.get().list.selectedIds;
      setError(null);
      setList({ bulkIssue: null });

      try {
        const collectionId = collection.id;
        const updated = await data.setPublishStatus(collectionId, ids, status, (journalRebuildFailures) => setNotice({ journalRebuildFailures }));
        const updatedById = new Map(updated.map((record) => [record.id, record] as const));
        if (session.meta.isCurrentCollection(collectionId)) {
          const page = store.get().list.articlePage;
          if (page && pages) {
            const { status: filter, selectedIds } = store.get().list;
            const checked = page.checked.map((row) => updatedById.get(row.id) ?? row)
              .filter((row) => selectedIds.has(row.id) && (filter === "all" || row.publishStatus === filter));
            setList({ articlePage: { ...page, checked }, selectedIds: new Set(checked.map((row) => row.id)) });
            await pages.refresh();
          } else setList((list) => ({ records: list.records.map((record) => updatedById.get(record.id) ?? record) }));
        }
        await refreshCollections();
      } catch (error) {
        if (attempt !== statusAttempt || checkedAtStart !== store.get().list.selectedIds || !session.meta.isCurrentCollection(collection.id)) return;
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

    async retryBulkIssue(issue) {
      // A dismissed toast can linger during its closing animation. Its command
      // must never apply to a new selection, even if the same IDs were rechecked.
      const list = store.get().list;
      if (issue !== list.bulkIssue || !list.selectionMode || !issue.otherIds.every((id) => list.selectedIds.has(id))) return;
      await actions.updateStatus(issue.status, issue.otherIds);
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
        const pager = paging();
        if (pager) {
          await pager.afterPublish();
        } else {
          await refreshRowsAndCount(collectionId);
          if (!session.meta.isCurrentCollection(collectionId)) return;
        }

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
        if (inboxRefused(collectionId, error)) return store.set(removeInbox);
        setError(describeCmsError(error));
      }
    }
  };

  return actions;
}
