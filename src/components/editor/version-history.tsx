import { useEffect, useMemo, useRef, useState } from "react";
import { ClockCounterClockwiseIcon } from "@phosphor-icons/react";
import { useCmsConnection } from "../../cms/backend-context";
import { describeCmsError } from "../../cms/errors";
import { hasPublishWorkflow, type CmsCollection, type CmsField, type CmsRecord, type CmsRecordValue } from "../../cms/types";
import { restVersionHistory, versionChanges, type RecordVersion, type VersionHistory } from "../../cms/version-history";
import { cn } from "../../lib/class-names";
import { selectOptionLabel } from "../../lib/table-values";
import { Button, ConfirmDialog, insetFocusRing, Modal, ScrollArea, useToast } from "../atoms";

const timestamp = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "medium" });
const preciseTimestamp = new Intl.DateTimeFormat("en", {
  month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3
});

function savedAt(versions: RecordVersion[], index: number) {
  const at = Date.parse(versions[index].createdAt);
  if (!Number.isFinite(at)) return versions[index].createdAt;
  const rapid = [versions[index - 1], versions[index + 1]].some(other =>
    other && Math.floor(Date.parse(other.createdAt) / 1000) === Math.floor(at / 1000)
  );
  return (rapid ? preciseTimestamp : timestamp).format(at);
}

function FieldValue({ field, value }: { field: CmsField; value: CmsRecordValue }) {
  if (value == null || value === "") return <span className="text-cms-subtle">Empty</span>;
  const content = typeof value === "boolean" ? value ? "Yes" : "No" : selectOptionLabel(field, value);
  // Render stored text as text, including markup, so formatting-only changes remain visible.
  return <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{content}</span>;
}

function Comparison({ collection, current, version }: { collection: CmsCollection; current: CmsRecord; version: RecordVersion }) {
  const fields = versionChanges(collection, current.values, version.values);
  return (
    <ScrollArea className="flex-1" viewportClassName="isolate" viewportProps={{ "aria-label": "Version comparison" }}>
      <div className="sticky top-0 grid grid-cols-2 gap-4 border-b border-cms-line-strong bg-cms-bg px-4 py-3">
        <span className="font-medium">Current</span>
        <span className="font-medium text-cms-pending">Selected version</span>
      </div>
      {fields.map(field => (
        <section key={field.key} className="border-b border-cms-line p-4 last:border-b-0">
          <h3 className="m-0 mb-2 text-ui font-medium text-cms-muted">{field.label}</h3>
          <div className="grid grid-cols-2 gap-4 leading-5">
            <FieldValue field={field} value={current.values[field.key]} />
            <FieldValue field={field} value={version.values[field.key]} />
          </div>
        </section>
      ))}
      {!fields.length && <p className="m-4 text-cms-muted">This version matches the current values.</p>}
    </ScrollArea>
  );
}

type Props = {
  collection: CmsCollection;
  record: CmsRecord;
  blocked: string | null;
  onClose: () => void;
  onRestored: (record: CmsRecord) => void;
};

export function VersionHistoryDialog({ collection, record, blocked, onClose, onRestored }: Props) {
  const toast = useToast();
  const { backend, apiFetch } = useCmsConnection();
  const client = useMemo<Promise<VersionHistory>>(() => backend.name === "mock"
    ? import("../../cms/mock-adapter").then(module => module.mockVersionHistory)
    : Promise.resolve(restVersionHistory(apiFetch)), [apiFetch, backend.name]);
  const [versions, setVersions] = useState<RecordVersion[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState({ offset: 0 });
  const [loading, setLoading] = useState(true);
  const [issue, setIssue] = useState<string | null>(null);
  const [selected, setSelected] = useState(0);
  const active = useRef(false);
  const [confirming, setConfirming] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const version = versions[selected];
  const editorial = hasPublishWorkflow(collection);
  const canRestore = version && !blocked && !restoring && versionChanges(collection, record.values, version.values).length > 0;

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void client.then(api => api.list(collection.id, record.id, page.offset, signal)).then(result => {
      if (signal.aborted) return;
      setVersions(previous => {
        const known = new Set(previous.map(item => item.id));
        return [...previous, ...result.versions.filter(item => !known.has(item.id))];
      });
      setHasMore(result.hasMore);
    }).catch(error => {
      if (!signal.aborted) setIssue(describeCmsError(error));
    }).finally(() => {
      if (!signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [client, collection.id, record.id, page]);

  function loadOlder() {
    setLoading(true);
    setIssue(null);
    setPage({ offset: versions.length });
  }

  async function restore() {
    if (!canRestore) return;
    setRestoring(true);
    setIssue(null);
    try {
      const saved = await (await client).restore(collection.id, record.id, version.id, record.modifiedAt);
      // A site switch, a reload or a different selection may have replaced the editor.
      if (!active.current) return;
      onRestored(saved);
      onClose();
      toast.push({ tone: "success", title: "Version restored" });
    } catch (error) {
      if (!active.current) return;
      setRestoring(false);
      setIssue(describeCmsError(error));
    }
  }

  return (
    <Modal
      open
      title="Version history"
      onClose={() => { if (!restoring) onClose(); }}
      className="w-216"
      bodyClassName="p-0"
      footer={
        <>
          <Button disabled={restoring} onClick={onClose}>Done</Button>
          {version && (
            <Button disabled={!canRestore} onClick={() => setConfirming(true)} variant="primary">
              {restoring ? "Restoring…" : "Restore version"}
            </Button>
          )}
        </>
      }
    >
      {version ? (
        <div className="flex h-[min(23rem,55vh)]">
          <ScrollArea className="w-56 shrink-0 border-r border-cms-line-strong" viewportClassName="isolate" viewportProps={{ "aria-label": "Previous saves" }}>
            <h3 className="sticky top-0 m-0 border-b border-cms-line-strong bg-cms-bg px-3 py-3 text-ui font-medium">Previous saves</h3>
            {versions.map((item, index) => {
              const fields = versionChanges(collection, record.values, item.values);
              const labels = fields.map(field => field.label).join(", ");
              return (
                <button
                  aria-current={selected === index ? "true" : undefined}
                  className={cn("grid w-full gap-1 border-b border-cms-line px-3 py-2 text-left hover:bg-cms-surface aria-current:bg-cms-raised aria-current:shadow-[inset_2px_0_var(--color-cms-accent)]", insetFocusRing)}
                  disabled={restoring}
                  key={item.id}
                  onClick={() => { setSelected(index); setIssue(null); }}
                  type="button"
                >
                  <time dateTime={item.createdAt} className="font-medium tabular-nums">{savedAt(versions, index)}</time>
                  <span title={labels} className="truncate text-cms-muted">{labels || "Matches current values"}</span>
                </button>
              );
            })}
            {hasMore && <Button className="m-2" disabled={loading || restoring} onClick={loadOlder}>{loading ? "Loading…" : "Load older versions"}</Button>}
          </ScrollArea>
          <Comparison key={version.id} collection={collection} current={record} version={version} />
        </div>
      ) : (
        <div className="grid justify-items-center gap-2 p-10 text-cms-muted" role="status">
          <ClockCounterClockwiseIcon aria-hidden="true" size={22} />
          {loading ? "Loading versions…" : issue ? <Button onClick={loadOlder}>Try again</Button> : "No previous versions yet. Your next edit will save a copy here."}
        </div>
      )}
      {(issue || blocked) && <p className="m-0 border-t border-cms-line p-3 text-cms-draft [overflow-wrap:anywhere]" role="alert">{issue || blocked}</p>}
      <ConfirmDialog
        open={confirming}
        title="Restore this version?"
        description={`Your current save will stay in version history. ${editorial
          ? record.publishStatus === "queued_to_publish"
            ? "Restoring removes this item from the publish queue. Your live site stays unchanged."
            : "Restoring replaces the working copy. Your live site stays unchanged."
          : "The changes will be saved immediately."}`}
        confirmLabel="Restore version"
        confirmVariant="primary"
        onOpenChange={setConfirming}
        onConfirm={() => void restore()}
      />
    </Modal>
  );
}
