/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog } from "../components/atoms";
import { discardPageCopy } from "../lib/discard-copy";
import { useAfterSave } from "../hooks/use-after-save";
import { useWorkspace } from "./hooks";

type PendingNavigation = { action: () => void; reason: "page" | "unsaved" | "not-saved"; lost?: string };

export type NavigationGuard = {
  /**
   * Runs `action` once leaving the current view cannot lose work:
   * - autosaving record: pending edits are flushed first; if that fails the
   *   editor is asked to discard or stay — an edit is never dropped silently;
   * - explicit-save record or dirty settings screen: asks to discard.
   */
  guard: (action: () => void) => void;
  /** Screens that own their draft report dirtiness here. `lost` says what leaving loses, in their own words. */
  setSettingsDirty: (dirty: boolean, lost?: string) => void;
  isSettingsDirty: boolean;
  /** Counts a settings save in flight until the returned function is called. Leaving waits for it. */
  beginSettingsSave: () => () => void;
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
  const [unsaved, setUnsaved] = useState<{ lost?: string } | null>(null);
  const isSettingsDirty = unsaved !== null;
  const [saves, setSaves] = useState(0);
  const beginSettingsSave = useCallback(() => {
    setSaves((count) => count + 1);
    return () => setSaves((count) => count - 1);
  }, []);
  const setSettingsDirty = useCallback((dirty: boolean, lost?: string) => setUnsaved(dirty ? { lost } : null), []);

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

  const leave = useCallback(
    (action: () => void) => {
      const request = ++latestRequest.current;
      if (unsaved) {
        ask({ action, reason: "page", lost: unsaved.lost });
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
    [actions, ask, store, unsaved, views]
  );
  const guard = useAfterSave(saves > 0, leave);

  const copy = pending?.reason === "page" ? {
    ...discardPageCopy, ...(pending.lost && { title: "Discard your changes?", description: pending.lost })
  } : {
    title: pending?.reason === "not-saved" ? "Changes not saved" : "Discard unsaved changes?",
    description: pending?.reason === "not-saved"
      ? "Your latest edits could not be saved. Leave and discard them, or cancel to stay and retry."
      : "You have unsaved changes. Discard them?",
    confirmLabel: "Discard"
  };
  const value = useMemo(() => ({ guard, setSettingsDirty, isSettingsDirty, beginSettingsSave }), [guard, isSettingsDirty, setSettingsDirty, beginSettingsSave]);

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

/** A settings screen says when it's saving, so leaving can wait rather than offer to discard. */
export function useReportSaving(saving: boolean) {
  const begin = useContext(NavigationContext)?.beginSettingsSave;
  useEffect(() => saving ? begin?.() : undefined, [begin, saving]);
}

export function useNavigationGuard(): NavigationGuard {
  const value = useContext(NavigationContext);
  if (!value) throw new Error("useNavigationGuard must be used within <NavigationGuardProvider>.");
  return value;
}
