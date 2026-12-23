import { useEffect, useState } from "react";
import type { SiteUsage } from "../cms/site-forms";

/** What a site holds. Without a `value` once it has loaded, the numbers couldn't be read. */
export function useSiteUsage(load: (() => Promise<SiteUsage>) | undefined): { loading: boolean; value?: SiteUsage } {
  const [usage, setUsage] = useState<{ loading: boolean; value?: SiteUsage }>({ loading: true });
  useEffect(() => {
    if (!load) return;
    let current = true;
    load().then(
      (value) => { if (current) setUsage({ loading: false, value }); },
      () => { if (current) setUsage({ loading: false }); }
    );
    return () => { current = false; };
  }, [load]);
  return usage;
}
