import { useCallback, useContext } from "react";
import { useStoreSelector } from "./store";
import type { WorkspaceState } from "./state";
import { WorkspaceContext, type CollectionsView, type RecordListView, type RecordSessionView, type WorkspaceController } from "./controller";

export function useWorkspace(): WorkspaceController {
  const controller = useContext(WorkspaceContext);
  if (!controller) throw new Error("Workspace hooks must be used within <WorkspaceProvider>.");
  return controller;
}

/**
 * Reads the collections the workspace already holds, without subscribing: for a
 * loader that needs a target's fields. Empty outside a workspace.
 */
export function useHeldCollections() {
  const store = useContext(WorkspaceContext)?.store;
  return useCallback(() => store?.get().collections.items ?? [], [store]);
}

/** Selects from the whole workspace state (cross-cutting values such as the last error). */
export function useWorkspaceState<T>(selector: (state: WorkspaceState) => T, isEqual?: (a: T, b: T) => boolean): T {
  return useStoreSelector(useWorkspace().store, selector, isEqual);
}

/**
 * Selector hooks: each component subscribes to exactly the slice it renders,
 * so typing in a field re-renders the field and the save state, not the
 * record list or the top bar.
 */
export function useCollections<T>(selector: (view: CollectionsView) => T, isEqual?: (a: T, b: T) => boolean): T {
  const { store, views } = useWorkspace();
  const select = useCallback((state: Parameters<typeof views.collections>[0]) => selector(views.collections(state)), [selector, views]);
  return useStoreSelector(store, select, isEqual);
}

export function useRecordList<T>(selector: (view: RecordListView) => T, isEqual?: (a: T, b: T) => boolean): T {
  const { store, views } = useWorkspace();
  const select = useCallback((state: Parameters<typeof views.list>[0]) => selector(views.list(state)), [selector, views]);
  return useStoreSelector(store, select, isEqual);
}

export function useRecordSession<T>(selector: (view: RecordSessionView) => T, isEqual?: (a: T, b: T) => boolean): T {
  const { store, views } = useWorkspace();
  const select = useCallback((state: Parameters<typeof views.session>[0]) => selector(views.session(state)), [selector, views]);
  return useStoreSelector(store, select, isEqual);
}

/** Stable action bundles; safe to call from any handler or effect. */
export function useWorkspaceActions() {
  return useWorkspace().actions;
}

export function useRecordSessionMeta() {
  return useWorkspace().meta.session;
}
