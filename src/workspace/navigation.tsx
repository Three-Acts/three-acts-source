/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog } from "../components/atoms";
import { discardPageCopy } from "../lib/discard-copy";
import { useWorkspace } from "./hooks";

type PendingNavigation = { action: () => void; reason: "settings" | "unsaved" | "not-saved" };

export type NavigationGuard = {
  /**
   * Runs `action` once leaving the current view cannot lose work:
   * - autosaving record: pending edits are flushed first; if that fails the
   *   editor is asked to discard or stay — an edit is never dropped silently;
   * - explicit-save record or dirty settings screen: asks to discard.
   */
  guard: (action: () => void) => void;
  /** Settings screens own their draft and report dirtiness here. */
  setSettingsDirty: (dirty: boolean) => void;
  isSettingsDirty: boolean;
};

const NavigationContext = createContext<NavigationGuard | null>(null);

export function NavigationGuardProvider({ children }: { children: ReactNode }) {
  const { actions, store, views } = useWorkspace();
  // Kept after the dialog closes, so its wording doesn't change while it fades out.
  const [pending, setPending] = useState<PendingNavigation>();
  const [isAsking, setIsAsking] = useState(false);
  const ask = useCallback((navigation: PendingNavigation) => {
    setPending(navigation);
    setIsAsking(true);
  }, []);
  const [isSettingsDirty, setSettingsDirty] = useState(false);

  // Browser Back leaves the editor document. Protect settings drafts there
  // as well as when the user takes one of the editor's guarded actions.
  useEffect(() => {
    if (!isSettingsDirty) return;
    function protectDraft(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", protectDraft);
    return () => window.removeEventListener("beforeunload", protectDraft);
  }, [isSettingsDirty]);
  // Only the latest navigation request may run after an awaited flush.
  const latestRequest = useRef(0);

  const guard = useCallback(
    (action: () => void) => {
      const request = ++latestRequest.current;
      if (isSettingsDirty) {
        ask({ action, reason: "settings" });
        return;
      }
      void (async () => {
        let session = views.session(store.get());
        // An upload in progress is unsaved work too: let it land (it is then
        // saved with the record, or asked about) instead of dropping it.
        if (session.record && session.uploadingField !== null) {
          await actions.session.settleUploads();
          if (request !== latestRequest.current) return;
          session = views.session(store.get());
        }
        if (session.autosaves && session.record && (session.isDirty || session.isSaving)) {
          const saved = await actions.session.flush();
          if (request !== latestRequest.current) return;
          if (saved) action();
          else ask({ action, reason: "not-saved" });
          return;
        }
        if (session.isDirty) {
          ask({ action, reason: "unsaved" });
          return;
        }
        action();
      })();
    },
    [actions, ask, isSettingsDirty, store, views]
  );

  const copy = pending?.reason === "settings" ? discardPageCopy : {
    title: pending?.reason === "not-saved" ? "Changes not saved" : "Discard unsaved changes?",
    description: pending?.reason === "not-saved"
      ? "Your latest edits could not be saved. Leave and discard them, or cancel to stay and retry."
      : "You have unsaved changes. Discard them?",
    confirmLabel: "Discard"
  };
  const value = useMemo(() => ({ guard, setSettingsDirty, isSettingsDirty }), [guard, isSettingsDirty]);

  return (
    <NavigationContext.Provider value={value}>
      {children}
      <ConfirmDialog
        {...copy}
        onConfirm={() => {
          actions.session.discard();
          setSettingsDirty(false);
          pending?.action();
        }}
        onOpenChange={setIsAsking}
        open={isAsking}
      />
    </NavigationContext.Provider>
  );
}

/** The guard when rendered inside the workspace, or null (e.g. a standalone editor). */
export function useOptionalNavigationGuard(): NavigationGuard | null {
  return useContext(NavigationContext);
}

export function useNavigationGuard(): NavigationGuard {
  const value = useContext(NavigationContext);
  if (!value) throw new Error("useNavigationGuard must be used within <NavigationGuardProvider>.");
  return value;
}
