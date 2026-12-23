import { useEffect, useMemo, useRef } from "react";
import { useToast } from "../components/atoms";
import { useCmsConnection } from "../cms/backend-context";
import { mockSchedules } from "../cms/mock-schedules";
import { restSchedules, type PublishSchedule } from "../cms/publish-schedules";

/** Failures already closed, so each is announced until someone has seen it. */
function seen(key: string): string[] {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "[]") as string[];
  } catch {
    return [];
  }
}

/** A schedule runs with nobody watching: say when one has failed, wherever the person is. */
export function useScheduleFailures(onView: () => void) {
  const { apiFetch, backend, site, workspace } = useCmsConnection();
  const toast = useToast();
  const view = useRef(onView);
  useEffect(() => { view.current = onView; });
  const mock = backend.name === "mock";
  const scope = JSON.stringify([workspace?.key, site?.slug]);
  const client = useMemo(() => mock ? mockSchedules(backend, scope) : restSchedules(apiFetch), [apiFetch, backend, mock, scope]);

  useEffect(() => {
    const key = `three-acts:seen-schedule-failures:${backend.name}:${scope}`;
    const controller = new AbortController();
    let shown = "";
    let toastId = "";
    let timer = 0;
    let announced: PublishSchedule[] = [];
    const markSeen = () => {
      try {
        window.localStorage.setItem(key, JSON.stringify([...announced.map(({ id }) => id), ...seen(key)].slice(0, 100)));
      } catch {
        // Without storage it is said again on the next visit.
      }
    };
    async function look() {
      window.clearTimeout(timer);
      // A site without scheduling, or a passing failure, says nothing: Schedules reports its own.
      const jobs = await client.list(controller.signal).catch(() => []);
      if (controller.signal.aborted) return;
      const known = new Set(seen(key));
      const failed = jobs.filter(({ id, status }) => status === "failed" && !known.has(id));
      const ids = failed.map(({ id }) => id).join();
      if (failed.length && ids !== shown) {
        if (toastId) toast.dismiss(toastId);
        shown = ids;
        announced = failed;
        toastId = toast.push({
          tone: "error",
          emphasis: "tinted",
          title: failed.length === 1 ? "A scheduled publish failed" : `${failed.length} scheduled publishes failed`,
          description: `${failed[0].title}: ${failed[0].message ?? "Open Publish to see why."}`,
          actions: [{ label: "Open Publish", onClick: () => { markSeen(); toast.dismiss(toastId); view.current(); } }],
          onClose: markSeen
        });
      }
      timer = window.setTimeout(() => void look(), mock ? 3000 : 60_000);
    }
    // Deferred: Base UI's toasts flush synchronously, which React refuses inside an effect.
    timer = window.setTimeout(() => void look(), 0);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      if (toastId) window.setTimeout(() => toast.dismiss(toastId), 0);
    };
  }, [backend.name, client, mock, scope, toast]);
}
