import { useCallback, useEffect, useState } from "react";
import { contentFailure, type ContentFailure } from "../components/site-content/content-errors";

/** Loads one of a site's settings, with a way to try again. A late answer never replaces a newer one. */
export function useSiteContent<Value>(load: () => Promise<Value>, fallback: string) {
  const [attempt, setAttempt] = useState(0);
  const [value, setValue] = useState<Value>();
  const [failure, setFailure] = useState<ContentFailure>();
  useEffect(() => {
    let current = true;
    load().then(
      (next) => { if (current) { setValue(next); setFailure(undefined); } },
      (error: unknown) => { if (current) setFailure(contentFailure(error, fallback)); }
    );
    return () => { current = false; };
  }, [attempt, fallback, load]);
  const reload = useCallback(() => {
    setValue(undefined);
    setFailure(undefined);
    setAttempt((count) => count + 1);
  }, []);
  return { failure, reload, setValue, value };
}
