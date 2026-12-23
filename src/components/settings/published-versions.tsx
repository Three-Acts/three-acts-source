import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowCounterClockwiseIcon, ClockCounterClockwiseIcon } from "@phosphor-icons/react";
import type { MembersView } from "@three-acts/authoring/agency";
import { useCmsConnection, type SiteAdministration } from "../../cms/backend-context";
import { liveRevision, restSiteHistory, type PublishedVersion, type SiteHistory } from "../../cms/site-history";
import { useSitePublishing } from "../../hooks/use-site-publishing";
import { cn } from "../../lib/class-names";
import { formatDateTime } from "../../lib/format";
import { versionActor, versionDay, versionEvent } from "../../lib/published-versions";
import { Button, columnHeaderClass, ConfirmDialog, ScrollArea, useToast, type ToastOptions } from "../atoms";
import { refusalMessage, RETRY_COPY } from "../dashboard/action-toasts";
import { CardMenu } from "../dashboard/card-menu";
import { historyFailure } from "../site-content/content-errors";
import { SettingsLoadState } from "./settings-shell";

const PAGE = 25;
const rowClass = "grid grid-cols-[300fr_340fr_463fr_--spacing(7)] items-center px-3";

/** `closed`: the person closed the message that offers Retry. `final`: trying again can't help. */
type Failure = { kind: "shown" | "closed" } | { kind: "final"; message: string };

type Props = {
  loadMembers: SiteAdministration["members"];
  /** The site's content changed under every other screen. */
  onRestored: () => void;
};

/** Every publish of the site, to put the live site back to how it was. */
export function PublishedVersions({ loadMembers, onRestored }: Props) {
  const { apiFetch, backend } = useCmsConnection();
  const { info, rebuild, running } = useSitePublishing();
  const toast = useToast();
  const client = useMemo<Promise<SiteHistory>>(() => backend.name === "mock"
    ? import("../../cms/mock-adapter").then((module) => module.mockSiteHistory)
    : Promise.resolve(restSiteHistory(apiFetch)), [apiFetch, backend.name]);
  const [versions, setVersions] = useState<PublishedVersion[]>();
  const [more, setMore] = useState(false);
  const [failure, setFailure] = useState<Failure>();
  const [loading, setLoading] = useState(true);
  const [request, setRequest] = useState({ offset: 0 });
  const [people, setPeople] = useState<MembersView>();
  // Kept after the dialog closes, so its words don't change while it fades out.
  const [asked, setAsked] = useState<PublishedVersion>();
  const [asking, setAsking] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const load = useCallback((offset: number) => {
    setLoading(true);
    setFailure(undefined);
    setRequest({ offset });
  }, []);

  useEffect(() => {
    let current = true;
    client.then((history) => history.versions(request.offset, PAGE)).then((next) => {
      if (!current) return;
      setVersions((shown = []) => {
        const kept = request.offset ? shown : [];
        const known = new Set(kept.map(({ revision }) => revision));
        return [...kept, ...next.filter(({ revision }) => !known.has(revision))];
      });
      setMore(next.length === PAGE);
    }, (error: unknown) => {
      if (!current) return;
      const { final, message } = historyFailure(error, "Published versions aren’t available on this website.", RETRY_COPY);
      setFailure(final ? { kind: "final", message } : { kind: "shown" });
    }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [client, request]);

  useEffect(() => {
    let current = true;
    // Names are a nicety. Without them the list still shows when each publish happened.
    loadMembers().then((next) => { if (current) setPeople(next); }, () => {});
    return () => { current = false; };
  }, [loadMembers]);

  const failed = failure?.kind === "shown";
  useEffect(() => {
    if (!failed) return;
    let id = "";
    // Base UI's toasts flush synchronously, which React refuses inside an effect.
    const timer = window.setTimeout(() => {
      id = toast.push({
        tone: "error", emphasis: "tinted", title: "Couldn’t load published versions", description: RETRY_COPY,
        actions: [{ label: "Retry", onClick: () => load(request.offset) }],
        onClose: () => setFailure((shown) => shown && { kind: "closed" })
      });
    }, 0);
    return () => {
      window.clearTimeout(timer);
      if (id) window.setTimeout(() => toast.dismiss(id), 0);
    };
  }, [failed, load, request, toast]);

  /** Finishes even when the person has moved on to another page: its toast follows it there. */
  async function restore(version: PublishedVersion) {
    if (!versions) return;
    const day = versionDay(version.publishedAt);
    setRestoring(true);
    let id = "";
    let closed = false;
    // Closed on the way, the result still arrives, as a new toast.
    const show = (options: ToastOptions) => {
      const next = { ...options, onClose: () => { closed = true; } };
      if (id && !closed) return toast.update(id, next);
      closed = false;
      id = toast.push(next);
    };
    show({ tone: "loading", title: `Restoring the site to ${day}…` });
    try {
      const history = await client;
      await history.restore(version.revision, await liveRevision(history, versions, PAGE));
      show({ tone: "success", title: `Site restored to ${day}`, duration: 8000 });
      onRestored();
      load(0);
      // A site without a website yet has nothing to build.
      if (!info || info.destinations?.production) rebuild(["production"]);
    } catch (error) {
      const refused = refusalMessage(error);
      const conflict = (error as { code?: unknown } | null)?.code === "conflict";
      if (conflict) load(0);
      show({
        tone: "error", emphasis: "tinted", title: "Couldn’t restore the site",
        description: conflict ? "The site changed just now. Check the newest version, then restore." : refused ?? "Your live site hasn’t changed.",
        actions: conflict || refused ? undefined : [{ label: "Try again", onClick: () => { toast.dismiss(id); void restore(version); } }]
      });
    } finally {
      setRestoring(false);
    }
  }

  function askToRestore(version: PublishedVersion) {
    if (running) return void toast.push({ tone: "info", title: "Publishing is still running", description: "Restore this version when it’s done.", duration: 5000 });
    setAsked(version);
    setAsking(true);
  }

  if (!versions) {
    if (!failure) return <SettingsLoadState failed={false} name="Published versions" onRetry={() => load(0)} />;
    return (
      <div className="grid flex-1 place-content-center justify-items-center gap-1 p-8 text-center text-cms-muted" role="status">
        <p className="m-0 text-ui">{failure.kind === "final" ? failure.message : "No versions to show"}</p>
        {failure.kind === "shown" ? <p className="m-0 text-micro">They couldn’t be loaded. Retry from the message in the corner.</p> : null}
        {failure.kind === "closed" ? <Button className="mt-2" onClick={() => load(0)}>Try again</Button> : null}
      </div>
    );
  }
  if (!versions.length) {
    return (
      <div className="grid flex-1 place-content-center justify-items-center gap-2.5 p-8 text-center">
        <span className="grid size-9 place-items-center rounded-cms-lg bg-cms-surface text-cms-muted"><ClockCounterClockwiseIcon aria-hidden="true" size={14} weight="duotone" /></span>
        <p className="m-0 text-ui font-semibold text-cms-text">Nothing has been published yet</p>
      </div>
    );
  }
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div aria-label="Published versions" role="table">
        <div className={cn(columnHeaderClass, rowClass)} role="row">
          <span role="columnheader">Published</span>
          <span role="columnheader">Event</span>
          <span role="columnheader">By</span>
          <span role="columnheader"><span className="sr-only">Actions</span></span>
        </div>
        {versions.map((version, index) => {
          const published = formatDateTime(version.publishedAt);
          return (
            <div className={cn(rowClass, "min-h-10 border-b border-cms-line text-ui text-cms-muted")} key={version.revision} role="row">
              <span className="truncate font-medium tabular-nums text-cms-text" role="cell">{published}</span>
              <span className="truncate" role="cell">{versionEvent(version)}</span>
              <span className="truncate" role="cell">{versionActor(version, people)}</span>
              <span className="flex" role="cell">
                {/* The newest version is what the site was last given, so there's nothing to go back to. */}
                {index === 0 ? null : (
                  <CardMenu
                    items={[{
                      label: "Restore this version…", icon: <ArrowCounterClockwiseIcon aria-hidden="true" size={14} />, disabled: restoring,
                      onSelect: () => askToRestore(version)
                    }]}
                    label={`Actions for ${published}`}
                  />
                )}
              </span>
            </div>
          );
        })}
      </div>
      {failure?.kind === "final" ? <p className="m-0 p-3 text-ui text-cms-muted" role="status">{failure.message}</p> : more ? (
        <div className="p-3"><Button disabled={loading} onClick={() => load(versions.length)}>{loading ? "Loading…" : "Show older versions"}</Button></div>
      ) : null}
      <ConfirmDialog
        confirmLabel="Restore"
        confirmVariant="primary"
        description={`${asked?.event === "staging" ? "Your live site changes to this staging version." : "Your live site goes back to how it was then."} Redirects go back too: ones added since are deleted. Items deleted since come back. Unpublished changes are replaced (each item’s version history keeps them), and items added since are taken off the site. Today’s version stays in the list.`}
        onConfirm={() => { if (asked) void restore(asked); }}
        onOpenChange={setAsking}
        open={asking}
        title={`Restore the site to ${asked ? versionDay(asked.publishedAt) : ""}?`}
      />
    </ScrollArea>
  );
}
