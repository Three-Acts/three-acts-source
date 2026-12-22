import { useCallback, useEffect, useState } from "react";
import { notOnThisSite } from "../components/site-content/content-errors";
import type { SiteUsage } from "../cms/site-forms";

export type SiteUsageState = {
  /** `unknown` until the first answer. `unavailable` when this person, site or API has no usage to show. */
  state: "unknown" | "ready" | "failed" | "unavailable";
  value?: SiteUsage;
  reload: () => void;
};

/** What a site uses of its limits. Also tells whether the site keeps published versions: both belong to the shared database. */
export function useSiteUsage(load: (() => Promise<SiteUsage>) | undefined): SiteUsageState {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ state: "unknown" | "ready" | "failed" | "unavailable"; value?: SiteUsage }>({ state: "unknown" });
  useEffect(() => {
    if (!load) return;
    let current = true;
    load().then(
      (value) => { if (current) setResult({ state: "ready", value }); },
      (error: unknown) => { if (current) setResult({ state: notOnThisSite(error) ? "unavailable" : "failed" }); }
    );
    return () => { current = false; };
  }, [attempt, load]);
  const reload = useCallback(() => {
    setResult({ state: "unknown" });
    setAttempt((count) => count + 1);
  }, []);
  return load ? { ...result, reload } : { state: "unavailable", reload };
}
