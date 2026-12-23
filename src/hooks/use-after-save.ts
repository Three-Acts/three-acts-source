import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useToast } from "../components/atoms";

/**
 * A save on its way can't be called back, so asking to discard during one would
 * be a false promise. Holds the request to leave until the save has landed;
 * then `proceed` decides again, and only asks if something is still unsaved.
 */
export function useAfterSave(saving: boolean, proceed: (action: () => void) => void): (action: () => void) => void {
  const toast = useToast();
  const [held, setHeld] = useState<{ action: () => void } | null>(null);
  const latest = useRef(proceed);
  const busy = useRef(saving);
  useLayoutEffect(() => {
    latest.current = proceed;
    busy.current = saving;
  });

  useEffect(() => {
    if (!held) return;
    if (!saving) {
      // A turn later, so the screen has reported what the save left unsaved.
      const timer = window.setTimeout(() => {
        setHeld(null);
        latest.current(held.action);
      }, 0);
      return () => window.clearTimeout(timer);
    }
    let id = "";
    // Base UI's toasts flush synchronously, which React refuses inside an effect.
    const show = window.setTimeout(() => {
      id = toast.push({ tone: "loading", title: "Still saving…", description: "You’ll move on when your changes are saved." });
    }, 0);
    return () => {
      window.clearTimeout(show);
      if (id) window.setTimeout(() => toast.dismiss(id), 0);
    };
  }, [held, saving, toast]);

  // Stable, like the guard it wraps.
  return useCallback((action: () => void) => {
    if (busy.current) setHeld({ action });
    else {
      setHeld(null);
      latest.current(action);
    }
  }, []);
}
