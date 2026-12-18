/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useToast } from "../components/atoms";
import { useCmsBackend } from "../cms/backend-context";
import { publishTargets } from "../cms/publish-targets";
import type { PublishTarget, SitePublishing } from "../cms/types";
import { reviewedVersions, type PublishChange } from "../components/workspace/publish-review-data";
import { publishToast, type PublishToast } from "../lib/publishing-copy";

type ReviewMode = "publish" | "deployment";
type ToastAction = { label: string; onClick: () => void };
export type PublishRun = "publish" | "rebuild";

type SitePublishingValue = {
  /** The Vercel project behind the site; null while loading, when it couldn't be read, or on a backend that can't publish. */
  info: SitePublishing | null;
  infoState: "loading" | "ready" | "error";
  refresh: () => Promise<boolean>;
  /** Domain changes answer with the new setup. */
  setInfo: (info: SitePublishing) => void;
  /** What's running: a publish (queue, then rebuild) or a rebuild alone. */
  running: PublishRun | null;
  publish: (changes: PublishChange[], targets: PublishTarget[], scope?: "selected") => void;
  beforePublish: () => Promise<unknown>;
  onScheduledPublish: () => void;
  rebuild: (targets?: PublishTarget[]) => void;
  activeTarget: PublishTarget | null;
  /** The top bar's publish panel: open for a publish, or to retry a rebuild. */
  review: { mode: ReviewMode; open: boolean; initialTargets?: PublishTarget[]; items?: PublishChange[] };
  openReview: (mode: ReviewMode) => void;
  openItemReview: (item: PublishChange) => void;
  closeReview: () => void;
};

const SitePublishingContext = createContext<SitePublishingValue | null>(null);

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
  const [activeTarget, setActiveTarget] = useState<PublishTarget | null>(null);
  const [review, setReview] = useState<SitePublishingValue["review"]>({ mode: "publish", open: false });
  const runningRef = useRef<PublishRun | null>(null);
  const infoRef = useRef<SitePublishing | null>(null);
  // Latest callbacks, so a run that outlives a render still calls the current ones.
  const callbacks = useRef({ beforePublish, onPublished });
  useEffect(() => {
    callbacks.current = { beforePublish, onPublished };
  });

  const requestId = useRef(0);
  const setInfo = useCallback((next: SitePublishing) => {
    requestId.current++;
    infoRef.current = next;
    setInfoState(next);
    setInfoLoadState("ready");
  }, []);

  const refresh = useCallback(() => {
    if (!backend.publishing) return Promise.resolve(false);
    const request = ++requestId.current;
    return backend.publishing.get().then(
      (next) => {
        if (request === requestId.current) setInfo(next);
        return true;
      },
      () => {
        if (request === requestId.current && !infoRef.current) setInfoLoadState("error");
        return false;
      }
    );
  }, [backend, setInfo]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const prepare = useCallback(() => callbacks.current.beforePublish?.() ?? Promise.resolve(), []);
  const onScheduledPublish = useCallback(() => {
    if (!mounted.current) return;
    callbacks.current.onPublished?.();
    void refresh();
  }, [refresh]);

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

  const openReview = useCallback((mode: ReviewMode, initialTargets?: PublishTarget[], items?: PublishChange[]) => {
    setReview({ mode, open: true, initialTargets, items });
    void refresh();
  }, [refresh]);
  const closeReview = useCallback(() => setReview((current) => ({ ...current, open: false })), []);

  const run = useCallback(
    async (targets: PublishTarget[], changes?: PublishChange[], scope?: "selected") => {
      // State alone can't stop two clicks in the same frame.
      if (runningRef.current || !targets.length || (scope && !changes?.length)) return;
      const records = changes && reviewedVersions(changes);
      const mode = records?.length ? "publish" : "rebuild";
      runningRef.current = mode;
      setRunning(mode);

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
      open({ kind: "starting", mode });
      try {
        const result = await publishTargets({
          backend, targets, reviewed: records, scope, destinations: infoRef.current?.destinations, environments: infoRef.current?.environments,
          beforePublish: prepare,
          onPublished: () => callbacks.current.onPublished?.(),
          onProgress: (target, phase) => {
            setActiveTarget(target);
            progress({ kind: phase, target });
          }
        });
        if (result.ok) {
          finish({ kind: "success", count: records?.length ?? 0, targets: result.completed });
        } else {
          // Only retry the failed destination. A new review is required to
          // continue to production after an unsuccessful staging build.
          const { target, reason, retry, completed } = result;
          const actions = retry ? [{
            label: retry === "deployment" ? "Retry rebuild" : "Try again",
            onClick: () => {
              toast.dismiss(id);
              openReview(retry, [target], retry === "publish" && scope ? changes : undefined);
            }
          }] : undefined;
          finish({ kind: "failure", target, reason, completed, unconfirmed: retry === null }, actions);
        }
      } finally {
        void refresh();
        runningRef.current = null;
        setActiveTarget(null);
        setRunning(null);
      }
    },
    [backend, openReview, prepare, refresh, toast]
  );

  const value = useMemo<SitePublishingValue>(
    () => ({
      info,
      infoState,
      refresh,
      setInfo,
      running,
      activeTarget,
      publish: (changes, targets, scope) => void run(targets, changes, scope),
      beforePublish: prepare,
      onScheduledPublish,
      rebuild: (targets) => targets ? void run(targets) : openReview("deployment"),
      review,
      openReview,
      openItemReview: (item) => openReview("publish", undefined, [item]),
      closeReview
    }),
    [activeTarget, closeReview, info, infoState, onScheduledPublish, openReview, prepare, refresh, review, run, running, setInfo]
  );

  return <SitePublishingContext.Provider value={value}>{children}</SitePublishingContext.Provider>;
}

export function useSitePublishing(): SitePublishingValue {
  const value = useContext(SitePublishingContext);
  if (!value) throw new Error("useSitePublishing must be used inside SitePublishingProvider");
  return value;
}
