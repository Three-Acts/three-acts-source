import { describeCmsError } from "../cms/errors";
import type { CmsDataAdapter } from "../cms/types";
import type { Store } from "./store";
import type { RecordSession } from "./record-session";
import type { WorkspaceState } from "./state";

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
  return async function refresh() {
    try {
      const items = await data.listCollections();
      store.set((state) => ({ ...state, collections: { ...state.collections, items } }));
    } catch (error) {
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
      data
        .listCollections()
        .then((items) => {
          if (!active) return;
          store.set((state) => ({
            ...state,
            collections: {
              ...state.collections,
              items,
              // Land on a regular collection; settings collections have their own workspace tabs.
              activeId: state.collections.activeId || (items.find((collection) => !collection.settingsView) ?? items[0])?.id || ""
            },
            // Only flip on the records spinner when a collection is actually about
            // to be fetched — otherwise it never gets cleared when the registry is empty.
            list: items.length > 0 ? { ...state.list, isLoading: true } : state.list
          }));
        })
        .catch((error) => {
          if (active) setError(describeCmsError(error));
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
        list: { ...state.list, isLoading: true, search: "", status: "all", sort: "modified-desc", fieldFilter: null, selectionMode: false, selectedIds: new Set(), isImportOpen: false }
      }));
      session.actions.reset();
    }
  };
}
