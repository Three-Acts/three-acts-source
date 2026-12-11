/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useToast } from "../components/atoms";
import { useCmsBackend } from "../cms/backend-context";
import { describeCmsError } from "../cms/errors";
import type { SiteDeployStatus, SitePublishing } from "../cms/types";
import { publishToast, siteHost, type PublishToast } from "../lib/publishing-copy";

type ReviewMode = "publish" | "deployment";
type ToastAction = { label: string; onClick: () => void };
export type PublishRun = "publish" | "rebuild";

type SitePublishingValue = {
  /** The Vercel project behind the site; null while loading, when it couldn't be read, or on a backend that can't publish. */
  info: SitePublishing | null;
  infoState: "loading" | "ready" | "error";
  refresh: () => Promise<void>;
  /** Domain changes answer with the new setup. */
  setInfo: (info: SitePublishing) => void;
  /** What's running: a publish (queue, then rebuild) or a rebuild alone. */
  running: PublishRun | null;
  /** Publishes the saved queue (`count` items were reviewed), then rebuilds. With nothing queued it only rebuilds. */
  publish: (count: number) => void;
  rebuild: () => void;
  /** The top bar's publish panel: open for a publish, or to retry a rebuild. */
  review: { mode: ReviewMode; open: boolean };
  openReview: (mode: ReviewMode) => void;
  closeReview: () => void;
};

const SitePublishingContext = createContext<SitePublishingValue | null>(null);

const BUILDING_POLL_MS = 2500;
const MAX_POLLS = 80;
const MAX_STATUS_FAILURES = 3;
const TERMINAL_STATES = new Set(["READY", "ERROR", "CANCELED"]);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type ProviderProps = {
  children: ReactNode;
  /** Runs before the queue is published (e.g. save the open record's pending edits). */
  beforePublish?: () => Promise<unknown>;
  onPublished?: () => void;
};

/**
 * Publishing for one site: its Vercel setup (for Settings › Publishing and the
 * publish panel's destination) and the publish and rebuild runs. Each run is
 * one toast, moved from "Publishing…" through "Rebuilding…" to its result, so
 * the progress sits over the page instead of in it.
 */
export function SitePublishingProvider({ beforePublish, children, onPublished }: ProviderProps) {
  const backend = useCmsBackend();
  const toast = useToast();
  const [info, setInfoState] = useState<SitePublishing | null>(null);
  const [infoState, setInfoLoadState] = useState<"loading" | "ready" | "error">(backend.publishing ? "loading" : "ready");
  const [running, setRunning] = useState<PublishRun | null>(null);
  const [review, setReview] = useState<{ mode: ReviewMode; open: boolean }>({ mode: "publish", open: false });
  const runningRef = useRef<PublishRun | null>(null);
  const infoRef = useRef<SitePublishing | null>(null);
  // Latest callbacks, so a run that outlives a render still calls the current ones.
  const callbacks = useRef({ beforePublish, onPublished });
  useEffect(() => {
    callbacks.current = { beforePublish, onPublished };
  });

  const setInfo = useCallback((next: SitePublishing) => {
    infoRef.current = next;
    setInfoState(next);
    setInfoLoadState("ready");
  }, []);

  const refresh = useCallback(async () => {
    if (!backend.publishing) return;
    try {
      setInfo(await backend.publishing.get());
    } catch {
      // Keep what's shown; only a first load with nothing to show is an error.
      if (!infoRef.current) setInfoLoadState("error");
    }
  }, [backend, setInfo]);

  useEffect(() => {
    if (!backend.publishing) return;
    let live = true;
    backend.publishing.get().then(
      (next) => {
        if (live) setInfo(next);
      },
      () => {
        if (live) setInfoLoadState("error");
      }
    );
    return () => {
      live = false;
    };
  }, [backend, setInfo]);

  // Leaving mid-publish would orphan the run; the browser asks first.
  useEffect(() => {
    if (!running) return;
    function protect(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [running]);

  // A failed rebuild's Try again starts the next run.
  const rerun = useRef<(requested: PublishRun, reviewed: number) => Promise<void>>(async () => {});

  const openReview = useCallback((mode: ReviewMode) => setReview({ mode, open: true }), []);
  const closeReview = useCallback(() => setReview((current) => ({ ...current, open: false })), []);

  const run = useCallback(
    async (requested: PublishRun, reviewed: number) => {
      // State alone can't stop two clicks in the same frame.
      if (runningRef.current) return;
      // A publish always reads the saved queue again (it may have changed since
      // the panel loaded); it's a rebuild only when nothing gets published.
      let mode: PublishRun = requested === "publish" && reviewed > 0 ? "publish" : "rebuild";
      runningRef.current = mode;
      setRunning(mode);
      const host = () => siteHost(infoRef.current);
      const primary = () => infoRef.current?.domains.find((domain) => domain.primary)?.name ?? null;

      // One toast follows the run. Closing it mid-run is allowed: the result
      // then arrives as a new toast, since a closed toast can't be updated.
      let id = "";
      let closed = false;
      const markClosed = () => {
        closed = true;
      };
      const show = (state: PublishToast, actions?: ToastAction[]) => ({ ...publishToast(state), actions, onClose: markClosed });
      const open = (state: PublishToast, actions?: ToastAction[]) => {
        closed = false;
        id = toast.push(show(state, actions));
      };
      const progress = (state: PublishToast) => {
        if (!closed) toast.update(id, show(state));
      };
      const finish = (state: PublishToast, actions?: ToastAction[]) => {
        if (closed) open(state, actions);
        else toast.update(id, show(state, actions));
      };
      open(mode === "publish" ? { kind: "publishing", count: reviewed } : { kind: "rebuilding", host: host() });
      let published = 0;

      const failed = () => {
        if (mode === "publish") {
          finish({ kind: "publish-build-failed" }, [
            {
              label: "Retry rebuild",
              onClick: () => {
                toast.dismiss(id);
                openReview("deployment");
              }
            }
          ]);
        } else {
          finish({ kind: "rebuild-failed", host: host(), liveSince: infoRef.current?.lastPublish?.at ?? null }, [
            {
              label: "Try again",
              onClick: () => {
                toast.dismiss(id);
                void rerun.current("rebuild", 0);
              }
            }
          ]);
        }
        void refresh();
      };

      try {
        if (requested === "publish") {
          // The open record's pending edits are saved first, so the queue is read
          // with them (best effort: a failed save stays reported in the editor).
          await callbacks.current.beforePublish?.().catch(() => {});
          try {
            ({ published } = await backend.data.publishQueued());
          } catch (error) {
            finish({ kind: "publish-refused", count: reviewed, reason: describeCmsError(error) }, [
              {
                label: "Try again",
                onClick: () => {
                  toast.dismiss(id);
                  openReview("publish");
                }
              }
            ]);
            return;
          }
          if (published > 0) callbacks.current.onPublished?.();
          mode = published > 0 ? "publish" : "rebuild";
          runningRef.current = mode;
          setRunning(mode);
        }

        const notSetUp: PublishToast = mode === "publish" ? { kind: "publish-not-set-up" } : { kind: "rebuild-not-set-up" };
        if (!backend.publishing) {
          finish(notSetUp);
          return;
        }
        const trigger = await backend.publishing.deploy();
        if (!trigger.triggered) {
          finish(notSetUp);
          return;
        }
        progress(mode === "publish" ? { kind: "building", count: published } : { kind: "rebuilding", host: host() });
        void refresh();

        // Polls until the new build finishes. A status check that fails is tried
        // again; only several in a row end the run as "couldn't confirm", since
        // the build itself may still succeed.
        let status: SiteDeployStatus = { state: "pending" };
        let deploymentId: string | undefined;
        let failures = 0;
        for (let attempt = 0; attempt < MAX_POLLS && failures < MAX_STATUS_FAILURES; attempt += 1) {
          await sleep(attempt === 0 ? 1200 : BUILDING_POLL_MS);
          try {
            status = await backend.publishing.deployStatus(
              deploymentId ? { id: deploymentId } : { after: trigger.baselineDeploymentId, since: trigger.triggeredAt }
            );
            failures = 0;
          } catch {
            failures += 1;
            status = { state: "unknown" };
            continue;
          }
          if (status.state === "unconfigured") break;
          if (!deploymentId && status.id) deploymentId = status.id;
          if (deploymentId && TERMINAL_STATES.has(status.state)) break;
        }
        await refresh();

        if (status.state === "READY") {
          finish(mode === "publish" ? { kind: "updated", count: published, primary: primary() } : { kind: "rebuilt", primary: primary() });
        } else if (status.state === "ERROR" || status.state === "CANCELED") {
          failed();
        } else {
          const url = primary() ? `https://${primary()}` : infoRef.current?.stagingUrl;
          finish({ kind: "not-confirmed" }, url ? [{ label: "Open site", onClick: () => window.open(url, "_blank", "noopener") }] : undefined);
        }
      } catch {
        // The rebuild couldn't be started (the content, if any, is published).
        failed();
      } finally {
        runningRef.current = null;
        setRunning(null);
      }

    },
    [backend, openReview, refresh, toast]
  );

  useEffect(() => {
    rerun.current = run;
  }, [run]);

  const value = useMemo<SitePublishingValue>(
    () => ({
      info,
      infoState,
      refresh,
      setInfo,
      running,
      publish: (count) => void run("publish", count),
      rebuild: () => void run("rebuild", 0),
      review,
      openReview,
      closeReview
    }),
    [closeReview, info, infoState, openReview, refresh, review, run, running, setInfo]
  );

  return <SitePublishingContext.Provider value={value}>{children}</SitePublishingContext.Provider>;
}

export function useSitePublishing(): SitePublishingValue {
  const value = useContext(SitePublishingContext);
  if (!value) throw new Error("useSitePublishing must be used inside SitePublishingProvider");
  return value;
}
