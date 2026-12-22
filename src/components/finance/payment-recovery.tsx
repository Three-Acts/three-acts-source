import { useEffect, useState } from "react";
import { ArrowsClockwiseIcon, ClockIcon } from "@phosphor-icons/react";
import { ApiRequestError, siteApiPaths, type RecoveryAttempt, type RecoveryQueueResponse } from "@three-acts/sdk";
import { useCmsConnection } from "../../cms/backend-context";
import { Bar, Button, Modal } from "../atoms";

const issues: Record<NonNullable<RecoveryAttempt["issue"]>, string> = {
  credentials: "Check the payment keys in the website’s Vercel project.",
  mismatch: "Review the payment details with the provider.",
  unavailable: "Verification failed. A retry is scheduled."
};

const timestamp = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function QueueItem({ attempt }: { attempt: RecoveryAttempt }) {
  const { createdAt, checks, id, issue, nextCheck, overdue, provider, status } = attempt;
  return (
    <li className="flex flex-col gap-1.5 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <span className="font-medium">{status === "reserved" ? "Stock reserved" : "Payment pending"} · {provider}</span>
        <time className="text-cms-muted" dateTime={createdAt}>{timestamp.format(new Date(createdAt))}</time>
      </div>
      <code className="select-all text-cms-text">{id}</code>
      <p className="m-0 text-cms-muted">
        {checks} {checks === 1 ? "check" : "checks"}
        {nextCheck && <> · Next eligible <time dateTime={nextCheck}>{timestamp.format(new Date(nextCheck))}</time></>}
      </p>
      {overdue || issue ? (
        <p className="m-0 text-cms-danger">{overdue ? "Open for over two hours. " : ""}{issue ? issues[issue] : "Check the recovery schedule."}</p>
      ) : null}
    </li>
  );
}

/** Keep recovery read-only in Source. Closing this view cannot change a payment. */
export function PaymentRecovery() {
  const { apiFetch, backend } = useCmsConnection();
  const [open, setOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<RecoveryQueueResponse | "error" | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (backend.name !== "rest") return;
    const controller = new AbortController();
    void apiFetch<RecoveryQueueResponse>(siteApiPaths.recovery(), { signal: controller.signal }).then(
      (queue) => {
        if (!controller.signal.aborted) setResult(queue);
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const unavailable = error instanceof ApiRequestError && [401, 403, 404].includes(error.status ?? 0);
        setResult(unavailable ? { available: false } : "error");
      }
    ).finally(() => {
      if (!controller.signal.aborted) setRefreshing(false);
    });
    return () => controller.abort();
  }, [apiFetch, backend.name, revision]);

  function refresh() {
    setRefreshing(true);
    setRevision((current) => current + 1);
  }

  if (!result || (result !== "error" && !result.available)) return null;
  const refreshButton = (
    <Button disabled={refreshing} onClick={refresh}>
      <ArrowsClockwiseIcon aria-hidden="true" size={13} />
      {refreshing ? "Refreshing…" : "Refresh"}
    </Button>
  );
  const problem = <p className="m-0 text-ui text-cms-danger" role="alert">Payment checks couldn’t load. Refresh to try again.</p>;
  if (result === "error" && !open) return <Bar end={refreshButton} start={problem} />;
  const queue = result === "error" ? null : result;
  const openCount = queue ? queue.attempts.length + (queue.more ? "+" : "") : "";
  const flagged = queue?.attempts.some(({ issue, overdue }) => issue || overdue);
  return (
    <>
      <Bar
        end={<Button onClick={() => { setOpen(true); refresh(); }}>Review payments</Button>}
        start={
          <div className="flex items-center gap-2 text-ui">
            <ClockIcon aria-hidden="true" size={14} />
            <span>{openCount} open {openCount === "1" ? "payment" : "payments"}</span>
            {flagged && <span className="text-cms-danger">Needs attention</span>}
          </div>
        }
      />
      <Modal footer={refreshButton} onClose={() => setOpen(false)} open={open} title="Open payments">
        {queue ? (
          <>
            <p className="m-0 leading-relaxed text-cms-muted">
              {queue.more && "Showing the 25 oldest payments. "}
              Only verified outcomes create an order or release a hold. Share the attempt ID with your payment administrator for help.
            </p>
            {queue.attempts.length ? (
              <ul className="m-0 mt-3 list-none divide-y divide-cms-line rounded-cms-lg border border-cms-line-strong p-0">
                {queue.attempts.map((attempt) => <QueueItem attempt={attempt} key={attempt.id} />)}
              </ul>
            ) : <p className="mb-0 mt-3 font-medium">No open payments.</p>}
          </>
        ) : problem}
      </Modal>
    </>
  );
}
