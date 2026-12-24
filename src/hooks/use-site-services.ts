import { useEffect, useState } from "react";
import { ApiRequestError } from "@three-acts/sdk";
import type { ApiFetch } from "@three-acts/sdk/auth";

export type Services = { members: boolean; activity: boolean; live: boolean };
const none: Services = { members: false, activity: false, live: false };
type Result = { api: ApiFetch; services?: Services; failed?: true };

/** Bind discovery to this site's signed transport, including during a workspace switch. */
export function useSiteServices(api?: ApiFetch) {
  const [result, setResult] = useState<Result>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!api) return;
    const controller = new AbortController();
    const { signal } = controller;
    api<Services>("/cms/site-services", { signal, cache: "no-store" }).then(data => {
      if (!signal.aborted) setResult({ api, services: {
        members: data?.members === true, live: data?.live === true, activity: data?.activity === true
      } });
    }, (error: unknown) => {
      if (signal.aborted) return;
      // An older API has no service discovery route.
      if (error instanceof ApiRequestError && [401, 403, 404].includes(error.status ?? 0)) setResult({ api, services: none });
      else setResult({ api, failed: true });
    });
    return () => controller.abort();
  }, [api, attempt]);

  const current = result?.api === api ? result : undefined;
  return {
    services: api ? current?.services : none,
    failed: current?.failed,
    retry: () => { setResult(undefined); setAttempt(n => n + 1); }
  };
}
