import { useEffect, useId, useState } from "react";
import { ArrowUpRightIcon, CaretDownIcon, CaretRightIcon, DatabaseIcon, FileIcon, GearSixIcon, ImageIcon, ShoppingCartIcon, SpinnerGapIcon, WarningCircleIcon, XIcon } from "@phosphor-icons/react";
import { Popover } from "@base-ui/react/popover";
import { useCmsBackend } from "../../cms/backend-context";
import type { PublishTarget, ReviewedRecord } from "../../cms/types";
import { describeCmsError } from "../../cms/errors";
import { launchCopyNotice } from "../../lib/publishing-copy";
import { cn } from "../../lib/class-names";
import { BareIconButton, Button, Checkbox, Counter, focusRing, insetFocusRing, PopoverFooter, PopoverHeader, PopoverPopup, ScrollArea } from "../atoms";
import { collectionArea } from "../site/site-areas";
import { destinationUrl, loadQueuedChanges, type QueuedChange } from "./publish-review-data";
import { LocalPublishReview, type LocalReviewActions } from "./local-publish-review";

type QueueReview = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; changes: QueuedChange[] };

/** Only the target ID goes to the API. Links are display metadata from this site's configuration. */
export type PublishDestination = {
  id: PublishTarget;
  label: string;
  url?: string;
  disabledReason?: string;
};

type PublishReviewProps = {
  homepageSource?: "launch";
  localReview?: LocalReviewActions;
  destinations: PublishDestination[];
  initialTargets?: PublishTarget[];
  mode: "publish" | "deployment";
  onClose: () => void;
  onOpenRecord: (collectionId: string, recordId: string) => void;
  onConfirm: (count: number, records: ReviewedRecord[], targets: PublishTarget[]) => void;
  open: boolean;
};

function changeSource({ collection }: QueuedChange) {
  if (collection.id === "media-library") return { Icon: ImageIcon, label: "Image replacement" };
  if (collection.settingsView === "pages") return { Icon: FileIcon, label: "Pages" };
  if (collection.settingsView) return { Icon: GearSixIcon, label: collection.label };
  if (collectionArea(collection.id) === "ecommerce") return { Icon: ShoppingCartIcon, label: `Ecommerce · ${collection.label}` };
  return { Icon: DatabaseIcon, label: `CMS · ${collection.label}`, color: "text-cms-connection" };
}

function QueuedChanges({ changes, onOpenRecord }: { changes: QueuedChange[]; onOpenRecord: PublishReviewProps["onOpenRecord"] }) {
  const [expanded, setExpanded] = useState(() => changes.some(({ addressChange }) => addressChange));
  const listId = useId();
  return (
    <section aria-label="Queued publication changes" className="border-t border-cms-line">
      <button
        aria-controls={expanded ? listId : undefined}
        aria-expanded={expanded}
        aria-label={`Queued changes (${changes.length})`}
        className={cn("flex h-bar w-full items-center gap-2 px-3 font-medium hover:bg-cms-raised", insetFocusRing)}
        onClick={() => setExpanded(!expanded)}
        type="button"
      >
        Queued changes
        <Counter className="bg-cms-pending-surface text-cms-pending" value={changes.length} />
        <CaretDownIcon aria-hidden="true" className={cn("ml-auto text-cms-muted", expanded && "rotate-180")} size={14} />
      </button>
      {expanded && (
        <ScrollArea id={listId} viewportClassName="h-auto max-h-52" viewportProps={{ "aria-label": "Queued changes" }}>
          <ul className="m-0 list-none p-0 pb-1.5">
            {changes.map((change) => {
              const { collection, id, title } = change;
              const { Icon, label, color } = changeSource(change);
              return (
                <li key={`${collection.id}/${id}`}>
                  <button
                    className={cn("group flex w-full items-center gap-2.5 py-1.5 pr-4 pl-3 text-left hover:bg-cms-raised", insetFocusRing)}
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
  if (props.mode === "publish" && props.localReview && publishing?.localRelease) {
    return <LocalPublishReview {...props.localReview} open={props.open} onClose={props.onClose} request={publishing.localRelease} />;
  }
  return <DestinationReview {...props} />;
}

function DestinationReview({ homepageSource, destinations, initialTargets = ["staging"], mode, onClose, onConfirm, onOpenRecord, open }: PublishReviewProps) {
  const { data } = useCmsBackend();
  const [review, setReview] = useState<QueueReview>({ state: "loading" });
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState(initialTargets);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setReview({ state: "loading" });
      setSelected(initialTargets);
    }
  }

  useEffect(() => {
    if (!open || mode !== "publish") return;
    const controller = new AbortController();
    const { signal } = controller;
    void loadQueuedChanges(data, signal).then(
      (changes) => { if (!signal.aborted) setReview({ state: "ready", changes }); },
      (error: unknown) => { if (!signal.aborted) setReview({ state: "error", message: describeCmsError(error) }); }
    );
    return () => controller.abort();
  }, [data, mode, open, revision]);

  const options = destinations.map(({ id, label, url, disabledReason }) => {
    const href = destinationUrl(url);
    const reason = disabledReason || (!href && (id === "production" ? "No custom domain connected" : "Staging unavailable"));
    return { id, label, href, reason };
  });
  const targets = options.filter(({ id, reason }) => !reason && selected.includes(id)).map(({ id }) => id);
  const canConfirm = targets.length > 0 && (mode === "deployment" || review.state === "ready");

  function confirm() {
    if (!canConfirm) return;
    const changes = mode === "publish" && review.state === "ready" ? review.changes : [];
    onConfirm(changes.length, changes.map(({ collection, id, modifiedAt }) => ({ collectionId: collection.id, id, modifiedAt })), targets);
  }

  return (
    <PopoverPopup className="max-h-[min(34rem,var(--available-height))] w-96" collisionPadding={8} sideOffset={8}>
      <PopoverHeader
        end={
          <BareIconButton aria-label="Close publication options" onClick={onClose}>
            <XIcon aria-hidden="true" size={14} />
          </BareIconButton>
        }
        title={mode === "deployment" ? "Retry site rebuild" : "Publish site"}
      />
      <ScrollArea className="flex min-h-0 flex-1 flex-col overflow-hidden" viewportClassName="min-h-0 h-auto flex-1">
        <section aria-label="Publish destinations" className="grid gap-0.5 px-3 py-2.5">
          <h3 className="m-0 mb-1 text-ui font-medium text-cms-muted">Destinations</h3>
          {options.map(({ id, label, href, reason }) => (
            <div className="flex min-h-8 min-w-0 items-center gap-3" data-destination-id={id} key={id}>
              <label className={cn("flex min-h-8 w-26 shrink-0 items-center gap-2 font-medium", reason ? "cursor-not-allowed text-cms-subtle" : "cursor-pointer")}>
                <Checkbox
                  ariaLabel={label}
                  checked={targets.includes(id)}
                  disabled={Boolean(reason)}
                  onChange={(checked) => setSelected((current) => checked ? [...current, id] : current.filter((target) => target !== id))}
                />
                {label}
              </label>
              {href ? (
                <a
                  aria-label={`Open ${label} in a new tab, ${href}`}
                  className={cn("ml-auto flex min-w-0 items-center gap-1 rounded-cms-sm text-cms-muted hover:text-cms-text hover:underline", focusRing)}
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
        ) : review.changes.length > 0 ? (
          <QueuedChanges changes={review.changes} onOpenRecord={(collectionId, id) => { onClose(); onOpenRecord(collectionId, id); }} />
        ) : (
          <p className="m-0 border-t border-cms-line p-3 text-cms-muted">No queued changes. Publish to rebuild this site.</p>
        )}
      </ScrollArea>
      <PopoverFooter
        end={
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button disabled={!canConfirm} onClick={confirm} variant="primary">Publish</Button>
          </>
        }
      />
    </PopoverPopup>
  );
}
