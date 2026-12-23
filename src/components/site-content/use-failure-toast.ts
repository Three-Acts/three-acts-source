import { useCallback, useEffect, useRef } from "react";
import { useToast } from "../atoms";
import { contentFailure, type ContentFailure } from "./content-errors";

/** One toast for what a screen couldn't do. It goes when the next try works, or with the screen. */
export function useFailureToast() {
  const toast = useToast();
  const shown = useRef<string | undefined>(undefined);
  const clear = useCallback(() => {
    if (shown.current) toast.dismiss(shown.current);
    shown.current = undefined;
  }, [toast]);
  // Toast calls flush synchronously, which React rejects inside an effect.
  useEffect(() => () => { window.setTimeout(clear, 0); }, [clear]);

  function show(title: string, { message, stale }: ContentFailure, latest: { title: string; load: () => void }) {
    clear();
    shown.current = toast.push(stale
      ? { tone: "warning", title: latest.title, description: message, actions: [{ label: "Load latest", onClick: () => { clear(); latest.load(); } }] }
      : { tone: "error", emphasis: "tinted", title, description: message });
  }
  return { clear, show };
}

/** What a menu couldn't do. Nothing is open that could load the latest, so trying again is enough. */
export function useMenuFailure(stale: string) {
  const toast = useToast();
  return (title: string, error: unknown) => {
    const failure = contentFailure(error, "Check your connection and try again.");
    toast.push({ tone: "error", emphasis: "tinted", title, description: failure.stale ? stale : failure.message, duration: 8000 });
  };
}
