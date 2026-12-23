import { useEffect, useMemo, type ReactNode } from "react";
import { useCmsConnection } from "../cms/backend-context";
import { lockInbox } from "./collections";
import { selectIsDirty } from "./state";
import { useStoreSelector } from "./store";
import { createWorkspaceController, WorkspaceContext, type WorkspaceController } from "./controller";

/**
 * Owns the workspace state (collections, record list, record session) for
 * everything below it. Siblings — sidebar, table, list pane, editor parts,
 * top bar — read it through selector hooks instead of props.
 *
 * Pass `controller` to swap the implementation (tests, a different backend
 * shape); by default one is created from the injected CMS backend.
 */
export function WorkspaceProvider({ children, controller: injected }: { children: ReactNode; controller?: WorkspaceController }) {
  const { backend, site, workspace } = useCmsConnection();
  const draftScope = workspace && site && site.slug !== "main" ? `${workspace.key}:${site.slug}` : workspace?.key;
  const controller = useMemo(() => injected ?? createWorkspaceController(backend, draftScope, {
    pagedArticles: import.meta.env?.DEV && backend.name === "rest" && new URLSearchParams(window.location.search).get("pagedArticles") === "1"
  }), [backend, injected, draftScope]);
  const { store, actions } = controller;

  useEffect(() => controller.connect(), [controller]);

  useEffect(() => {
    const onLock = () => {
      if (store.get().collections.activeId === "form-submissions") actions.session.reset();
      store.set(lockInbox);
    };
    window.addEventListener("editor-session-locked", onLock);
    return () => window.removeEventListener("editor-session-locked", onLock);
  }, [actions, store]);

  useEffect(() => actions.collections.load(), [actions]);

  const activeId = useStoreSelector(store, selectActiveId);
  useEffect(() => (activeId ? actions.list.load(activeId) : undefined), [actions, activeId]);

  const selectedId = useStoreSelector(store, selectSelectedId);
  const draftId = useStoreSelector(store, selectDraftId);
  const loadAttempt = useStoreSelector(store, selectLoadAttempt);
  useEffect(() => {
    if (!selectedId || !activeId) return;
    // Already holding this record in memory (just created or duplicated) —
    // nothing to refetch. (The derived draft selector is what makes sure
    // nothing stale renders while a *different* id is being fetched.)
    if (draftId === selectedId) return;
    return actions.session.load(activeId, selectedId);
  }, [actions, activeId, draftId, loadAttempt, selectedId]);

  // Discourage navigating away (closing the tab, reloading) with unsaved edits.
  const isDirty = useStoreSelector(store, selectIsDirty);
  const isUploading = useStoreSelector(store, selectIsUploading);
  useEffect(() => {
    if (!isDirty && !isUploading) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty, isUploading]);

  // Autosave flushes whenever the page may be going away: tab hidden,
  // pagehide, and the workspace unmounting (sign-out, hot reload).
  useEffect(() => {
    const flush = () => void actions.session.flush();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      // Final flush, then stop the queue's timers so no backoff retry outlives the workspace.
      void actions.session.shutdown();
    };
  }, [actions]);

  return <WorkspaceContext.Provider value={controller}>{children}</WorkspaceContext.Provider>;
}

const selectActiveId = (state: { collections: { activeId: string } }) => state.collections.activeId;
const selectSelectedId = (state: { session: { selectedId: string | null } }) => state.session.selectedId;
const selectIsUploading = (state: { session: { uploadingField: string | null } }) => state.session.uploadingField !== null;
const selectDraftId = (state: { session: { draft: { id: string } | null } }) => state.session.draft?.id ?? null;
const selectLoadAttempt = (state: { session: { loadAttempt: number } }) => state.session.loadAttempt;
