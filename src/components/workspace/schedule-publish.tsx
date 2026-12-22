import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowLeftIcon, ArrowsClockwiseIcon, CalendarBlankIcon, CaretDownIcon, SpinnerGapIcon } from "@phosphor-icons/react";
import { useCmsConnection } from "../../cms/backend-context";
import { describeCmsError } from "../../cms/errors";
import { mockSchedules } from "../../cms/mock-schedules";
import { restSchedules, scheduleInstant, type PublishSchedule, type ScheduleClient, type ScheduleItem } from "../../cms/publish-schedules";
import type { PublishTarget, ReviewedRecord } from "../../cms/types";
import { useSitePublishing } from "../../hooks/use-site-publishing";
import { cn } from "../../lib/class-names";
import { formatDateTime, toDateTimeLocal } from "../../lib/format";
import { BareIconButton, Button, FormField, Input, PopoverFooter, ScrollArea, useToast } from "../atoms";

export type SchedulePanel = "actions" | "list" | "create";

type ScheduleProps = {
  panel: SchedulePanel;
  setPanel: (panel: SchedulePanel) => void;
  open: boolean;
  reviewed: ReviewedRecord[];
  targets: PublishTarget[];
  onClose: () => void;
  onConfirm: () => void;
  canConfirm: boolean;
};

const labels = { staging: "Staging", production: "Production" };
const statusLabels = {
  scheduled: "Scheduled", running: "Publishing", deploying: "Building",
  published: "Published", failed: "Failed", cancelled: "Cancelled"
};
const timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;

function ScheduledItems({ id, client }: { id: string; client: ScheduleClient }) {
  const [items, setItems] = useState<ScheduleItem[]>();
  const [error, setError] = useState("");
  const [limit, setLimit] = useState(50);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void client.items(id, signal).then(
      rows => { if (!signal.aborted) setItems(rows); },
      reason => { if (!signal.aborted) setError(describeCmsError(reason)); }
    );
    return () => controller.abort();
  }, [client, id]);

  if (error) return <p className="m-0 text-cms-danger" role="alert">{error}</p>;
  if (!items) return <p className="m-0 text-cms-muted" role="status">Loading items…</p>;
  return (
    <>
      <ul aria-label="Scheduled versions" className="m-0 list-none p-0">
        {items.slice(0, limit).map(item => (
          <li className="grid gap-0.5 border-t border-cms-line py-1.5 wrap-anywhere" key={`${item.collectionId}/${item.id}`}>
            <span>{item.title}</span>
            <span className="text-cms-muted">{item.collectionLabel} · Saved <time dateTime={item.modifiedAt}>{formatDateTime(item.modifiedAt)}</time></span>
          </li>
        ))}
      </ul>
      {items.length > limit && <Button onClick={() => setLimit(count => count + 50)}>Show more items</Button>}
    </>
  );
}

function ScheduleList({ client, mock }: { client: ScheduleClient; mock: boolean }) {
  const [items, setItems] = useState<PublishSchedule[]>();
  const [error, setError] = useState("");
  const [cancelError, setCancelError] = useState("");
  const [revision, setRevision] = useState(0);
  const [confirmId, setConfirmId] = useState<string>();
  const [expanded, setExpanded] = useState<string>();
  const detailId = useId();
  const [cancelling, setCancelling] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);

  useEffect(() => {
    if (cancelling) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number;
    async function refresh() {
      try {
        const jobs = await client.list(signal);
        if (signal.aborted) return;
        setItems(jobs);
        setError("");
        if (jobs.some(job => ["scheduled", "running", "deploying"].includes(job.status))) {
          timer = window.setTimeout(refresh, mock ? 3000 : 15000);
        }
      } catch (reason) {
        if (!signal.aborted) setError(describeCmsError(reason));
      }
    }
    void refresh();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [client, revision, cancelling, mock]);

  async function cancel(id: string) {
    setCancelling(true);
    setCancelError("");
    try {
      setItems(await client.cancel(id));
    } catch (reason) {
      setCancelError(describeCmsError(reason));
    } finally {
      setCancelling(false);
      setConfirmId(undefined);
      heading.current?.focus();
    }
  }

  return (
    <section aria-label="Publication schedules" className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-1.5">
        <h3 className="m-0 truncate text-ui text-cms-muted outline-none" ref={heading} tabIndex={-1}>Times in {timeZone}</h3>
        <BareIconButton aria-label="Refresh schedules" disabled={cancelling} onClick={() => { setCancelError(""); setRevision(value => value + 1); }}>
          <ArrowsClockwiseIcon aria-hidden="true" size={14} />
        </BareIconButton>
      </div>
      <ScrollArea className="flex min-h-0 flex-1 flex-col overflow-hidden" viewportClassName="h-auto min-h-0 flex-1">
        {error || cancelError ? <p role="alert" className="m-0 px-3 pb-3 text-cms-danger">{error || cancelError}</p> : null}
        {!items && !error ? <p role="status" className="m-0 px-3 pb-3 text-cms-muted">Loading schedules…</p> : null}
        {items?.length === 0 ? <p className="m-0 px-3 pb-3 text-cms-muted">No scheduled publishes yet.</p> : null}
        {items?.map(item => (
          <div className="grid min-w-0 gap-0.5 border-t border-cms-line px-3 py-2" key={item.id}>
            <div className="flex min-w-0 items-center gap-2">
              <span className="min-w-0 truncate font-medium" title={item.title}>{item.title}</span>
              {item.itemCount > 1 ? <span className="shrink-0 text-cms-muted">+{item.itemCount - 1} more</span> : null}
              <span className={cn("ml-auto shrink-0", item.status === "failed" ? "text-cms-danger" :
                item.status === "published" ? "text-cms-success" : "text-cms-muted")}>{statusLabels[item.status]}</span>
            </div>
            <span className="text-cms-muted">{labels[item.target]} · <time dateTime={item.scheduledAt}>{formatDateTime(item.scheduledAt)}</time></span>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <Button
                aria-controls={expanded === item.id ? detailId : undefined}
                aria-expanded={expanded === item.id}
                className="-ml-2"
                onClick={() => setExpanded(expanded === item.id ? undefined : item.id)}
                variant="ghost"
              >
                <CaretDownIcon aria-hidden="true" className={cn(expanded === item.id && "rotate-180")} size={12} />
                {expanded === item.id ? "Hide" : "View"} {item.itemCount === 1 ? "item" : "items"}
              </Button>
              {item.status === "scheduled" && item.id !== confirmId ? (
                <Button aria-label={`Cancel schedule for ${item.title}`} disabled={cancelling} onClick={() => setConfirmId(item.id)} variant="ghost">
                  Cancel
                </Button>
              ) : null}
            </div>
            {item.message ? <p className="m-0 mt-1 text-cms-muted wrap-anywhere">{item.message}</p> : null}
            {item.status === "scheduled" && item.id === confirmId ? (
              <div className="mt-1 flex justify-end gap-1.5">
                <Button autoFocus disabled={cancelling} onClick={() => setConfirmId(undefined)}>Keep</Button>
                <Button disabled={cancelling} onClick={() => void cancel(item.id)} variant="danger">Cancel schedule</Button>
              </div>
            ) : null}
            {expanded === item.id ? <div id={detailId}><ScheduledItems client={client} id={item.id} /></div> : null}
          </div>
        ))}
      </ScrollArea>
    </section>
  );
}

function ScheduleActions({ panel, setPanel, onClose, onConfirm, canConfirm, reviewed, targets }: ScheduleProps) {
  const { backend, site, workspace, apiFetch } = useCmsConnection();
  const { info, beforePublish, onScheduledPublish } = useSitePublishing();
  const toast = useToast();
  const mock = backend.name === "mock";
  const client = useMemo(() => mock ? mockSchedules(backend, JSON.stringify([workspace?.key, site?.slug]), onScheduledPublish)
    : restSchedules(apiFetch), [mock, backend, workspace?.key, site?.slug, onScheduledPublish, apiFetch]);
  const [local, setLocal] = useState("");
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const target = targets.length === 1 ? targets[0] : undefined;
  const version = target && info?.environments?.[target]?.version;
  const time = scheduleInstant(local, now);
  const problem = !target ? "Choose one destination above for each schedule." :
    !version ? "Review the publishing settings before scheduling." :
    !reviewed.length ? "Select at least one saved item." : "";
  const [returnTo, setReturnTo] = useState<typeof panel>();
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  function back() {
    setReturnTo(panel);
    setPanel("actions");
  }

  async function submit() {
    if (busy || !target || !version || !canConfirm || problem) return;
    const { instant, error: invalid } = scheduleInstant(local, Date.now());
    if (!instant) {
      setError(invalid ?? "Choose a valid time.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (await beforePublish() === false) throw new Error("Save or resolve the open item before scheduling.");
      await client.create({ target, reviewed, version, scheduledAt: instant });
      toast.push({ tone: "success", title: "Publication scheduled", description: `${labels[target]} · ${formatDateTime(instant)}`, duration: 3000 });
      if (mounted.current) onClose();
    } catch (reason) {
      setError(describeCmsError(reason));
      setBusy(false);
    }
  }

  if (panel === "actions") {
    return (
      <PopoverFooter
        start={<Button autoFocus={returnTo === "list"} onClick={() => setPanel("list")} variant="ghost">
          <CalendarBlankIcon aria-hidden="true" size={14} />Schedules
        </Button>}
        end={<>
          <Button onClick={onClose}>Cancel</Button>
          {reviewed.length > 0 ? (
            <Button autoFocus={returnTo === "create"} disabled={!canConfirm} onClick={() => {
              setNow(Date.now());
              setLocal(toDateTimeLocal(new Date(Date.now() + 3_600_000).toISOString()));
              setError("");
              setPanel("create");
            }}>Schedule…</Button>
          ) : null}
          <Button disabled={!canConfirm} onClick={onConfirm} variant="primary">Publish</Button>
        </>}
      />
    );
  }

  return (
    <>
      {panel === "list" ? <ScheduleList client={client} mock={mock} /> : (
        <ScrollArea className="flex max-h-[50dvh] shrink-0 flex-col border-t border-cms-line" viewportClassName="h-auto min-h-0">
          <div className="grid min-w-0 gap-2 px-3 py-2.5">
            <FormField className="mb-0" label="Publish date and time" error={time.error}>
              <Input autoFocus type="datetime-local" min={toDateTimeLocal(new Date(now + 60000).toISOString())}
                disabled={busy} value={local} onChange={event => {
                  setLocal(event.target.value);
                  setNow(Date.now());
                  setError("");
                }} />
            </FormField>
            <p className="m-0 text-cms-muted">{timeZone}{time.instant ? " · " + new Date(time.instant).toLocaleString("en", { timeZoneName: "shortOffset", hour: "numeric", minute: "2-digit" }) : ""}</p>
            {problem || error ? (
              <p className="m-0 wrap-anywhere text-cms-danger" role="alert">{problem || error}</p>
            ) : (
              <p className="m-0 text-cms-muted">Changes to any selected item or the destination will stop this publish.</p>
            )}
            {mock ? <p className="m-0 text-cms-muted">In demo mode, keep this tab open. Reloading clears schedules.</p> : null}
          </div>
        </ScrollArea>
      )}
      <PopoverFooter
        start={<Button disabled={busy} onClick={back} variant="ghost"><ArrowLeftIcon aria-hidden="true" size={14} />Back</Button>}
        end={panel === "list" ? <Button onClick={onClose}>Done</Button> : (
          <Button disabled={busy || !canConfirm || Boolean(problem || time.error)} onClick={() => void submit()} variant="primary">
            {busy ? <SpinnerGapIcon aria-hidden="true" className="animate-spin" size={14} /> : null}
            Schedule publish
          </Button>
        )}
      />
    </>
  );
}

export function SchedulePublish(props: ScheduleProps) {
  return props.open ? <ScheduleActions {...props} /> : null;
}
