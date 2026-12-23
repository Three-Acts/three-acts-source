import { useEffect, useId, useState } from "react";
import { ArrowUpRightIcon, CaretDownIcon, CaretRightIcon, DatabaseIcon, FileIcon, GearSixIcon, GitBranchIcon, ImageIcon, ShoppingCartIcon, SpinnerGapIcon, WarningCircleIcon, XIcon } from "@phosphor-icons/react";
import { Popover } from "@base-ui/react/popover";
import { useCmsBackend } from "../../cms/backend-context";
import type { PublishTarget } from "../../cms/types";
import { describeCmsError } from "../../cms/errors";
import { useSitePublishing } from "../../hooks/use-site-publishing";
import { launchCopyNotice } from "../../lib/publishing-copy";
import { cn } from "../../lib/class-names";
import { BareIconButton, Button, Checkbox, Counter, focusRing, insetFocusRing, PopoverFooter, PopoverHeader, PopoverPopup, ScrollArea } from "../atoms";
import { collectionArea } from "../site/site-areas";
import { LocalPublishReview, type LocalReviewActions } from "./local-publish-review";
import { destinationUrl, loadQueuedChanges, reviewedVersions, type PublishChange } from "./publish-review-data";
import { SchedulePublish, type SchedulePanel } from "./schedule-publish";

type QueueReview = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; changes: PublishChange[] };

/** Only the target ID goes to the API. Links are display metadata from this site's configuration. */
export type PublishDestination = {
  id: PublishTarget;
  label: string;
  url?: string;
  branch?: string;
  disabledReason?: string;
};

type PublishReviewProps = {
  homepageSource?: "launch";
  localReview?: LocalReviewActions;
  destinations: PublishDestination[];
  initialTargets?: PublishTarget[];
  /** A review opened from the current editor or a retry must never expand to the whole queue. */
  items?: PublishChange[];
  mode: "publish" | "deployment";
  onClose: () => void;
  onOpenRecord: (collectionId: string, recordId: string) => void;
  onConfirm: (changes: PublishChange[], targets: PublishTarget[], scope?: "selected") => void;
  open: boolean;
};

function changeSource({ collection }: PublishChange) {
  if (collection.id === "media-library") return { Icon: ImageIcon, label: "Image replacement" };
  if (collection.settingsView === "pages") return { Icon: FileIcon, label: "Pages" };
  if (collection.settingsView) return { Icon: GearSixIcon, label: collection.label };
  if (collectionArea(collection.id) === "ecommerce") return { Icon: ShoppingCartIcon, label: `Ecommerce · ${collection.label}` };
  return { Icon: DatabaseIcon, label: `CMS · ${collection.label}`, color: "text-cms-connection" };
}

function QueuedChanges({ changes, omitted, onOmit, onOpenRecord }: {
  changes: PublishChange[];
  omitted: Set<PublishChange>;
  onOmit: (items: Set<PublishChange>) => void;
  onOpenRecord: PublishReviewProps["onOpenRecord"];
}) {
  const [expanded, setExpanded] = useState(() => changes.some(({ addressChange }) => addressChange));
  const listId = useId();
  return (
    <section aria-label="Queued publication changes" className="border-t border-cms-line">
      <button
        aria-controls={expanded ? listId : undefined}
        aria-expanded={expanded}
        aria-label={omitted.size ? `Queued changes ${changes.length - omitted.size} of ${changes.length} selected` : `Queued changes ${changes.length}`}
        className={cn("flex h-bar w-full items-center gap-2 px-3 font-medium hover:bg-cms-raised", insetFocusRing)}
        onClick={() => setExpanded(!expanded)}
        type="button"
      >
        Queued changes{" "}
        {omitted.size ? (
          <span className="text-cms-muted">{changes.length - omitted.size} of {changes.length} selected</span>
        ) : <Counter className="bg-cms-pending-surface text-cms-pending" value={changes.length} />}
        <CaretDownIcon aria-hidden="true" className={cn("ml-auto text-cms-muted", expanded && "rotate-180")} size={14} />
      </button>
      {expanded && (
        <ScrollArea id={listId} viewportClassName="h-auto max-h-52" viewportProps={{ "aria-label": "Queued changes" }}>
          <label className="flex cursor-pointer items-center gap-2.5 px-3 pb-2 text-cms-muted">
            <Checkbox
              ariaLabel="Select all queued changes"
              checked={omitted.size === 0}
              indeterminate={omitted.size > 0 && omitted.size < changes.length}
              onChange={checked => onOmit(new Set(checked ? [] : changes))}
            />
            Select all
          </label>
          <ul className="m-0 list-none p-0 pb-1.5">
            {changes.map((change) => {
              const { collection, id, title } = change;
              const { Icon, label, color } = changeSource(change);
              return (
                <li className="flex items-center gap-1 pl-3" key={`${collection.id}/${id}`}>
                  <Checkbox
                    ariaLabel={`Include ${title} in ${collection.label}`}
                    checked={!omitted.has(change)}
                    className="shrink-0"
                    onChange={checked => {
                      const next = new Set(omitted);
                      if (checked) next.delete(change);
                      else next.add(change);
                      onOmit(next);
                    }}
                  />
                  <button
                    className={cn("group flex min-w-0 flex-1 items-center gap-2.5 py-1.5 pr-4 pl-1.5 text-left hover:bg-cms-raised", insetFocusRing)}
                    onClick={() => onOpenRecord(collection.id, id)}
                    type="button"
                  >
                    <Icon aria-hidden="true" className={cn("shrink-0 text-cms-muted", color)} size={16} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-medium" title={title}>{title}</span>
                      <span className="truncate text-cms-muted">{label}</span>
                      {change.addressChange ? (
                        <span className={cn("mt-1", change.addressChange.redirect ? "text-cms-muted" : "text-cms-draft")}>
                          {change.addressChange.redirect ? "Permanent redirect" : "Address change without redirect"}
                          <span className="block break-all font-mono">{change.addressChange.from} → {change.addressChange.to}</span>
                        </span>
                      ) : null}
                    </span>
                    <CaretRightIcon aria-hidden="true" className="shrink-0 text-cms-subtle group-hover:text-cms-text" size={12} />
                  </button>
                </li>
              );
            })}
          </ul>
        </ScrollArea>
      )}
    </section>
  );
}

/** Every opening starts with a fresh saved queue and an explicit destination choice. */
export function PublishReview(props: PublishReviewProps) {
  const { publishing } = useCmsBackend();
  if (props.mode === "publish" && !props.items && props.localReview && publishing?.localRelease) {
    return <LocalPublishReview {...props.localReview} open={props.open} onClose={props.onClose} request={publishing.localRelease} />;
  }
  return <DestinationReview {...props} />;
}

function DestinationReview({ homepageSource, destinations, initialTargets = ["staging"], items, mode, onClose, onConfirm, onOpenRecord, open }: PublishReviewProps) {
  const { data, name } = useCmsBackend();
  const { info } = useSitePublishing();
  const [queue, setReview] = useState<QueueReview>({ state: "loading" });
  const [omitted, setOmitted] = useState<Set<PublishChange>>(() => new Set());
  const review: QueueReview = items ? { state: "ready", changes: items } : queue;
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState(initialTargets);
  const [panel, setPanel] = useState<SchedulePanel>("actions");
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setReview({ state: "loading" });
      setOmitted(new Set());
      setSelected(initialTargets);
      setPanel("actions");
    }
  }

  useEffect(() => {
    if (!open || mode !== "publish" || items) return;
    const controller = new AbortController();
    const { signal } = controller;
    void loadQueuedChanges(data, signal).then(
      (changes) => { if (!signal.aborted) setReview({ state: "ready", changes }); },
      (error: unknown) => { if (!signal.aborted) setReview({ state: "error", message: describeCmsError(error) }); }
    );
    return () => controller.abort();
  }, [data, items, mode, open, revision]);

  const limited = Boolean(items || omitted.size);
  const options = destinations.map(({ id, label, url, branch, disabledReason }) => {
    const href = destinationUrl(url);
    const reason = disabledReason || (!href && label + " unavailable") || (limited && !info?.environments?.[id]?.version && "Selected items unavailable");
    return { id, label, href, branch, reason };
  });
  const targets = options.filter(({ id, reason }) => !reason && selected.includes(id)).map(({ id }) => id);
  const changes = mode === "publish" && review.state === "ready" ? review.changes.filter(item => !omitted.has(item)) : [];
  const canConfirm = targets.length > 0 && (mode === "deployment" || (review.state === "ready" && (!limited || changes.length > 0)));
  const single = items?.length === 1 ? items[0] : null;
  const canSchedule = mode === "publish" && (name === "mock" || info?.scheduling === true);
  const showingSchedules = canSchedule && panel === "list";
  const subject = single ? (single.collection.settingsView === "pages" ? "Publish page" : "Publish item") : "Publish site";

  function confirm() {
    if (!canConfirm) return;
    onConfirm(changes, targets, limited ? "selected" : undefined);
  }

  return (
    <PopoverPopup className="max-h-[min(34rem,var(--available-height))] w-96" collisionPadding={8} sideOffset={8}>
      <PopoverHeader
        end={
          <BareIconButton aria-label="Close publication options" onClick={onClose}>
            <XIcon aria-hidden="true" size={14} />
          </BareIconButton>
        }
        title={mode === "deployment" ? "Rebuild site" : showingSchedules ? "Publication schedules" : subject}
      />
      <ScrollArea className={cn("min-h-0 flex-1 flex-col overflow-hidden", showingSchedules ? "hidden" : "flex")} viewportClassName="min-h-0 h-auto flex-1">
        <section aria-label="Publish destinations" className="grid gap-0.5 px-3 py-2.5">
          <h3 className="m-0 mb-1 text-ui font-medium text-cms-muted">Destinations</h3>
          {options.map(({ id, label, href, branch, reason }) => (
            <div className="grid min-h-8 min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 py-1" data-destination-id={id} key={id}>
              <label className={cn("flex min-h-6 w-26 shrink-0 items-center gap-2 font-medium", reason ? "cursor-not-allowed text-cms-subtle" : "cursor-pointer")}>
                <Checkbox
                  ariaLabel={label}
                  checked={targets.includes(id)}
                  disabled={Boolean(reason)}
                  onChange={(checked) => setSelected((current) => checked ? [...current, id] : current.filter((target) => target !== id))}
                />
                {label}
              </label>
              {branch && href ? (
                <span className="inline-flex min-w-0 items-center justify-self-end gap-1 font-mono text-cms-muted" title={branch}>
                  <GitBranchIcon aria-hidden="true" className="shrink-0" size={12} /><span className="truncate">{branch}</span>
                </span>
              ) : null}
              {href ? (
                <a
                  aria-label={`Open ${label} in a new tab, ${href}`}
                  className={cn("flex min-w-0 items-center justify-self-end gap-1 rounded-cms-sm text-cms-muted hover:text-cms-text hover:underline", branch && "col-span-2 ml-6", focusRing)}
                  href={href}
                  rel="noopener noreferrer"
                  target="_blank"
                  title={href}
                >
                  <span className="truncate">{href.replace(/\/$/, "")}</span>
                  <ArrowUpRightIcon aria-hidden="true" className="shrink-0" size={13} />
                </a>
              ) : null}
              {reason ? <span className="ml-auto text-right text-cms-subtle">{reason}</span> : null}
            </div>
          ))}
          {homepageSource === "launch" ? <p className="m-0 mt-2 text-cms-muted">{launchCopyNotice}</p> : null}
          {mode === "publish" && review.state === "ready" && review.changes.length > 0 && options.some(option => option.id === "staging" && !option.reason) ? (
            <p className="m-0 mt-2 text-cms-muted">Publishing to Staging keeps changes in the queue until you publish to Production.</p>
          ) : null}
        </section>
        {mode === "deployment" ? (
          <Popover.Description className="m-0 border-t border-cms-line p-3 text-cms-muted">Rebuild with the last published content.</Popover.Description>
        ) : review.state === "loading" ? (
          <p className="m-0 flex h-bar items-center gap-2 border-t border-cms-line px-3 text-cms-muted" role="status">
            <SpinnerGapIcon aria-hidden="true" className="animate-spin" size={13} />Checking queued changes…
          </p>
        ) : review.state === "error" ? (
          <div className="flex items-center gap-2 border-t border-cms-line p-3">
            <p className="m-0 flex flex-1 items-start gap-2 text-cms-danger" role="alert">
              <WarningCircleIcon aria-hidden="true" className="shrink-0" size={14} />{review.message}
            </p>
            <Button onClick={() => { setReview({ state: "loading" }); setRevision((current) => current + 1); }}>Try again</Button>
          </div>
        ) : single ? (
          <section className="grid gap-1 border-t border-cms-line p-3">
            <span className="text-cms-muted">{changeSource(single).label}</span>
            <span className="font-medium wrap-anywhere">{single.title}</span>
          </section>
        ) : review.changes.length > 0 ? (
          <QueuedChanges changes={review.changes} omitted={omitted} onOmit={setOmitted} onOpenRecord={(collectionId, id) => { onClose(); onOpenRecord(collectionId, id); }} />
        ) : (
          <p className="m-0 border-t border-cms-line p-3 text-cms-muted">No queued changes. Publish to rebuild this site.</p>
        )}
        {limited && (
          <Popover.Description className="m-0 border-t border-cms-line p-3 text-cms-muted">
            {changes.length ? "Pages that use this content will update too. Other drafts and queued changes stay as they are." : "Select at least one change to publish."}
          </Popover.Description>
        )}
      </ScrollArea>
      {canSchedule ? (
        <SchedulePublish
          open={open} panel={panel} setPanel={setPanel} reviewed={reviewedVersions(changes)}
          targets={targets} canConfirm={canConfirm} onConfirm={confirm} onClose={onClose}
        />
      ) : (
        <PopoverFooter end={
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button disabled={!canConfirm} onClick={confirm} variant="primary">{mode === "publish" ? "Publish" : "Rebuild"}</Button>
          </>
        } />
      )}
    </PopoverPopup>
  );
}
