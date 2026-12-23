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
export function useScheduleFailures(person: string, onView: () => void) {
  const { apiFetch, backend, site, workspace } = useCmsConnection();
  const toast = useToast();
  const view = useRef(onView);
  useEffect(() => { view.current = onView; });
  const mock = backend.name === "mock";
  const scope = JSON.stringify([workspace?.key, site?.slug]);
  const client = useMemo(() => mock ? mockSchedules(backend, scope) : restSchedules(apiFetch), [apiFetch, backend, mock, scope]);

  useEffect(() => {
    const key = `three-acts:seen-schedule-failures:${person}:${backend.name}:${scope}`;
    const controller = new AbortController();
    let timer = 0;
    // Only the person closing the notice counts as having seen it: not a newer one, another site or signing out.
    let notice: { ids: string[]; toastId: string; replaced?: boolean } | null = null;
    const markSeen = (ids: string[]) => {
      try {
        window.localStorage.setItem(key, JSON.stringify([...new Set([...ids, ...seen(key)])].slice(0, 100)));
      } catch {
        // Without storage it is said again on the next visit.
      }
    };
    const withdraw = () => {
      const old = notice;
      if (!old) return;
      old.replaced = true;
      window.setTimeout(() => toast.dismiss(old.toastId), 0);
    };
    function announce(failed: PublishSchedule[]) {
      withdraw();
      const shown: NonNullable<typeof notice> = notice = { ids: failed.map(({ id }) => id), toastId: "" };
      const close = () => { if (!shown.replaced) markSeen(shown.ids); };
      shown.toastId = toast.push({
        tone: "error",
        emphasis: "tinted",
        title: failed.length === 1 ? "A scheduled publish failed" : `${failed.length} scheduled publishes failed`,
        description: `${failed[0].title}: ${failed[0].message ?? "Open Publish to see why."}`,
        actions: [{ label: "Open Publish", onClick: () => { close(); toast.dismiss(shown.toastId); view.current(); } }],
        onClose: close
      });
    }
    async function look() {
      // A site without scheduling, or a passing failure, says nothing: Schedules reports its own.
      const jobs = await client.list(controller.signal).catch(() => []);
      if (controller.signal.aborted) return;
      const known = new Set([...seen(key), ...notice?.ids ?? []]);
      const failed = jobs.filter(({ id, status }) => status === "failed" && !seen(key).includes(id));
      if (failed.some(({ id }) => !known.has(id))) announce(failed);
      timer = window.setTimeout(() => void look(), mock ? 3000 : 60_000);
    }
    // Deferred: Base UI's toasts flush synchronously, which React refuses inside an effect.
    timer = window.setTimeout(() => void look(), 0);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      withdraw();
    };
  }, [backend.name, client, mock, person, scope, toast]);
}
