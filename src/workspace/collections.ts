import { editorGeneration, isEditorLocked } from "../auth/editor-lock";
import { describeCmsError } from "../cms/errors";
import { isCmsError, type CmsCollectionSummary, type CmsDataAdapter } from "../cms/types";
import type { Store } from "./store";
import type { RecordSession } from "./record-session";
import { createInitialState, type WorkspaceState } from "./state";

export function inboxRefused(id: string, error: unknown) {
  return id === "form-submissions" && isCmsError(error) && (error.code === "forbidden" || error.code === "unauthorized");
}

/** Mirrors the API's operator-only collections. The inbox has separate grants. */
export function requiresOperator(id: string) {
  return id === "customers" || id === "orders" || id === "discount-codes";
}

export function removeOperationalCollections(state: WorkspaceState) {
  return withCollections(state, state.collections.items.filter(({ id }) => !requiresOperator(id)));
}

/** A refused read is authoritative even if a subsequent registry request fails. */
export function removeInbox(state: WorkspaceState) {
  return withCollections(state, state.collections.items.filter(({ id }) => id !== "form-submissions"));
}

/** Hide private summaries immediately. Wait for a fresh registry before loading another list. */
export function lockInbox(state: WorkspaceState): WorkspaceState {
  if (state.collections.activeId !== "form-submissions") {
    const items = state.collections.items.filter(({ id }) => id !== "form-submissions");
    return { ...state, collections: { ...state.collections, items } };
  }
  return { ...createInitialState(), collections: { items: [], isLoading: false, activeId: "", inboxSuspended: "checking" } };
}

/** Drop private records and selections on revocation, preserving unrelated drafts. */
function withCollections(state: WorkspaceState, items: CmsCollectionSummary[], checked = false): WorkspaceState {
  const collections = { ...state.collections, items };
  if (checked) delete collections.loadError;
  if (!collections.activeId && checked) {
    collections.activeId = items.find((item) => !item.settingsView)?.id ?? "";
  }
  if (checked && collections.inboxSuspended) {
    delete collections.inboxSuspended;
    if (!items.some(({ id }) => id === "form-submissions")) {
      return { ...state, collections, notice: { inboxAccessChanged: true } };
    }
  }
  const inbox = collections.activeId === "form-submissions";
  if (!inbox && !requiresOperator(collections.activeId)) return { ...state, collections };
  const active = items.find(({ id }) => id === collections.activeId);
  if (!active) {
    const { list, session } = createInitialState();
    const activeId = isEditorLocked() ? "" : items.find((item) => !item.settingsView)?.id ?? "";
    return { ...state, collections: { ...collections, activeId }, list: { ...list, isLoading: Boolean(activeId) }, session,
      notice: inbox && !isEditorLocked() ? { inboxAccessChanged: true } : null,
      error: isEditorLocked() || inbox ? null : "This collection is no longer available. Ask a site administrator about access." };
  }
  if (inbox && active.submissionAccess !== "manage" && (state.list.isImportOpen || state.list.selectionMode)) {
    return { ...state, collections, list: { ...state.list, isImportOpen: false, selectionMode: false, selectedIds: new Set() } };
  }
  return { ...state, collections };
}

export type CollectionsActions = {
  /** Loads the registry summaries and lands on the first regular collection. Returns a cancel function. */
  load: () => () => void;
  /**
   * Re-fetches the registry and replaces the summaries wholesale (`count` and
   * `queuedCount`), leaving the active collection untouched. Called after
   * anything that can move a record's publish status or change a count.
   */
  refresh: () => Promise<void>;
  /** Opens another collection, resetting the list query, selection and record session. Unguarded — callers guard. */
  select: (collectionId: string) => void;
};

export function createCollectionsRefresher(store: Store<WorkspaceState>, data: CmsDataAdapter, setError: (message: string | null) => void) {
  let generation = 0;
  return async function refresh() {
    if (isEditorLocked()) return;
    const request = ++generation;
    const editor = editorGeneration();
    const current = () => request === generation && editor === editorGeneration() && !isEditorLocked();
    if (store.get().collections.inboxSuspended === "failed") {
      store.set((state) => ({ ...state, collections: { ...state.collections, inboxSuspended: "checking" } }));
    }
    try {
      const items = await data.listCollections();
      if (current()) store.set((state) => withCollections(state, items, true));
    } catch (error) {
      if (!current()) return;
      // With no confirmed registry we cannot distinguish an empty site from
      // a revoked grant. Keep the inbox closed and offer a persistent retry.
      if (store.get().collections.inboxSuspended) {
        store.set((state) => ({ ...state, collections: { ...state.collections, inboxSuspended: "failed" } }));
        return;
      }
      if (store.get().collections.loadError) {
        const message = describeCmsError(error) || "Check your connection and try again.";
        store.set((state) => ({ ...state, collections: { ...state.collections, loadError: message } }));
        return;
      }
      if (inboxRefused("form-submissions", error)) {
        store.set((state) => withCollections(state, state.collections.items.filter(({ id }) => id !== "form-submissions" && !requiresOperator(id)), true));
        const notice = store.get().notice;
        if (notice && typeof notice !== "string" && "inboxAccessChanged" in notice) return;
      }
      setError(describeCmsError(error));
    }
  };
}

export function createCollections(
  { store, data, setError, refresh }: { store: Store<WorkspaceState>; data: CmsDataAdapter; setError: (message: string | null) => void; refresh: () => Promise<void> },
  session: RecordSession
): CollectionsActions {
  return {
    load() {
      let active = true;
      const editor = editorGeneration();
      data
        .listCollections()
        .then((items) => {
          if (!active || editor !== editorGeneration() || isEditorLocked()) return;
          store.set((state) => {
            // Pages, assets and settings have their own screens. A site can have only those.
            const activeId = state.collections.activeId || items.find((item) => !item.settingsView)?.id || "";
            return {
              ...state,
              collections: { ...state.collections, items, activeId, loadError: undefined },
              list: { ...state.list, isLoading: Boolean(activeId) }
            };
          });
        })
        .catch((error) => {
          if (!active || editor !== editorGeneration() || isEditorLocked()) return;
          const message = describeCmsError(error) || "Check your connection and try again.";
          if (store.get().collections.items.length) setError(message);
          else store.set((state) => ({ ...state, collections: { ...state.collections, loadError: message } }));
        })
        .finally(() => {
          if (active) store.set((state) => ({ ...state, collections: { ...state.collections, isLoading: false } }));
        });
      return () => {
        active = false;
      };
    },

    refresh,

    select(collectionId) {
      if (collectionId === store.get().collections.activeId) {
        // Nothing changes, so don't flip the table into a "Loading records…"
        // state the id-keyed fetch effect will never clear.
        return;
      }

      store.set((state) => ({
        ...state,
        error: null,
        collections: { ...state.collections, activeId: collectionId },
        list: {
          ...state.list,
          records: [collectionId, state.collections.activeId].some((id) => id === "form-submissions" || requiresOperator(id)) ? [] : state.list.records,
          articlePage: undefined, bulkIssue: null, isLoading: true, loadError: null, search: "", status: "all", sort: "modified-desc", fieldFilter: null,
          selectionMode: false, selectedIds: new Set(), isImportOpen: false
        }
      }));
      session.actions.reset();
    }
  };
}
