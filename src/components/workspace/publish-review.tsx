import { useEffect, useState } from "react";
import { AlertCircle, Check, Globe2, Loader2, X } from "lucide-react";
import { Popover } from "@base-ui/react/popover";
import { useCmsBackend } from "../../cms/backend-context";
import { describeCmsError } from "../../cms/errors";
import type { CmsCollectionSummary, CmsRecord } from "../../cms/types";
import { getRecordTitle, hasPublishWorkflow } from "../../lib/records";
import { BareIconButton, Button, PopoverFooter, PopoverHeader, PopoverPopup, ScrollArea } from "../atoms";

type QueuedCollection = { collection: CmsCollectionSummary; records: CmsRecord[] };
type QueueReview = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; groups: QueuedCollection[] };

/** Display metadata for a supported publish target; it never defines a backend route. */
export type PublishDestination = {
  id: string;
  label: string;
  description: string;
  /** Only pass a URL supplied by the current site's configuration. */
  url?: string;
};

type PublishReviewProps = {
  destination: PublishDestination;
  mode: "publish" | "deployment";
  onClose: () => void;
  /** With the number of queued items reviewed; 0 means a rebuild. */
  onConfirm: (count: number) => void;
  open: boolean;
};

/**
 * Anchored saved-queue review inside its owning Popover.Root. Opening the
 * panel only reads content; every publication still needs explicit confirmation.
 */
export function PublishReview({ destination, mode, onClose, onConfirm, open }: PublishReviewProps) {
  const { data } = useCmsBackend();
  const [review, setReview] = useState<QueueReview>({ state: "loading" });
  const [revision, setRevision] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setReview({ state: "loading" });
  }

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const collections = await data.listCollections();
        const groups = await Promise.all(collections.filter(hasPublishWorkflow).map(async (collection) => {
          const { records } = await data.listRecords(collection.id, { publishStatus: "queued_to_publish" });
          return { collection, records: records.filter((record) => record.publishStatus === "queued_to_publish") };
        }));
        if (active) setReview({ state: "ready", groups: groups.filter((group) => group.records.length > 0) });
      } catch (error) {
        if (active) setReview({ state: "error", message: describeCmsError(error) });
      }
    }
    if (open && mode === "publish") void load();
    return () => { active = false; };
  }, [data, mode, open, revision]);

  const groups = review.state === "ready" ? review.groups : [];
  const count = groups.reduce((total, group) => total + group.records.length, 0);
  const rebuildOnly = mode === "deployment" || (review.state === "ready" && count === 0);
  const canConfirm = mode === "deployment" || review.state === "ready";
  const confirmLabel = !canConfirm ? (review.state === "loading" ? "Checking queue…" : "Publish items") : rebuildOnly ? "Rebuild site" : `Publish ${count} item${count === 1 ? "" : "s"}`;

  return (
    <PopoverPopup className="max-h-[min(36rem,var(--available-height))] w-96" collisionPadding={8} sideOffset={8}>
      <PopoverHeader
        end={
          <BareIconButton aria-label="Close publication options" onClick={onClose}>
            <X aria-hidden="true" size={14} />
          </BareIconButton>
        }
        title={mode === "deployment" ? "Retry site rebuild" : "Publish site"}
      />
      <ScrollArea className="flex min-h-0 flex-1 flex-col overflow-hidden" viewportClassName="min-h-0 h-auto flex-1 p-3">
        <div className="grid gap-3">
          <section aria-label="Publish destination" className="grid gap-1.5">
            <h3 className="m-0 text-ui font-medium text-cms-subtle">Destination</h3>
            <div className="flex items-center gap-2.5 rounded-cms border border-cms-line-strong bg-cms-bg px-2.5 py-2" data-destination-id={destination.id}>
              <Globe2 aria-hidden="true" className="shrink-0 text-cms-muted" size={15} />
              <div className="min-w-0 flex-1">
                <p className="m-0 font-medium text-cms-text">{destination.label}</p>
                <p className="m-0 mt-0.5 break-words text-cms-subtle">{destination.url ?? destination.description}</p>
              </div>
              <Check aria-hidden="true" className="shrink-0 text-cms-accent" size={14} />
              <span className="sr-only">Current destination</span>
            </div>
          </section>
          {mode === "deployment" ? (
            <>
              <Popover.Description className="m-0 leading-5 text-cms-muted">
                Retry the site rebuild using content already published. Newly queued items and saved drafts will stay as they are.
              </Popover.Description>
              <p className="m-0 rounded-cms border border-cms-line-strong bg-cms-bg p-2.5 text-cms-muted">No items are queued. Rebuilding uses the current published content.</p>
            </>
          ) : null}
          {mode === "publish" ? (
            review.state === "loading" ? (
              <p className="m-0 flex items-center gap-2 py-2 text-cms-muted" role="status"><Loader2 aria-hidden="true" className="animate-spin" size={13} />Checking the publish queue…</p>
            ) : review.state === "error" ? (
              <div className="grid gap-2 rounded-cms border border-cms-danger-line bg-cms-danger-surface p-2.5">
                <p className="m-0 flex items-start gap-2 text-cms-danger" role="alert"><AlertCircle aria-hidden="true" className="shrink-0" size={13} />{review.message}</p>
                <Button className="justify-self-start" onClick={() => { setReview({ state: "loading" }); setRevision((current) => current + 1); }}>Try again</Button>
              </div>
            ) : count > 0 ? (
              <section aria-label="Queued publication changes" className="grid gap-2 border-t border-cms-line pt-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="m-0 text-ui font-semibold">Queued changes</h3>
                  <span className="text-cms-muted tabular-nums">{count} {count === 1 ? "item" : "items"}</span>
                </div>
                {groups.map(({ collection, records }) => (
                    <section aria-label={`${collection.label} queued items`} key={collection.id}>
                      <div className="flex items-center justify-between gap-3 text-cms-muted">
                        <h4 className="m-0 text-ui font-medium">{collection.label}</h4>
                        <span className="tabular-nums">{records.length}</span>
                      </div>
                      <ul className="mb-0 mt-1.5 grid list-none gap-1.5 border-l border-cms-line-strong py-0.5 pl-2.5 text-cms-subtle">
                        {records.map((record) => <li className="break-words" key={record.id}>{getRecordTitle(collection, record)}</li>)}
                      </ul>
                    </section>
                  ))}
                <p className="m-0 leading-5 text-cms-subtle">The current saved queue is checked again when you publish.</p>
              </section>
            ) : (
              <p className="m-0 rounded-cms border border-cms-line-strong bg-cms-bg p-2.5 text-cms-muted">No items are queued. Rebuilding uses the current published content.</p>
            )
          ) : null}
        </div>
      </ScrollArea>
      <PopoverFooter
        end={
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button disabled={!canConfirm} onClick={() => onConfirm(mode === "deployment" ? 0 : count)} variant="primary">
              {confirmLabel}
            </Button>
          </>
        }
      />
    </PopoverPopup>
  );
}
