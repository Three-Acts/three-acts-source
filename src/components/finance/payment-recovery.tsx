import { useEffect, useRef, useState } from "react";
import { ArrowsClockwiseIcon, ClockIcon, WarningIcon } from "@phosphor-icons/react";
import { ApiRequestError, siteApiPaths } from "@three-acts/sdk";
import { useCmsConnection } from "../../cms/backend-context";
import { decisionFor, describeAttempt, providerName, queueSummary, resolvePaymentPath, type PaymentDecision, type RecoveryAttempt, type RecoveryQueue } from "../../cms/payment-recovery";
import { useWorkspace } from "../../workspace";
import { Bar, Button, ConfirmDialog, Modal, useToast } from "../atoms";
import { RETRY_COPY, refusalMessage, serviceMessage } from "../dashboard/action-toasts";

const timestamp = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

type DecisionCopy = {
  button: string; title: string; description: (provider: string) => string; variant: "danger" | "primary"; done: string; failed: string;
};

const decisions: Record<PaymentDecision, DecisionCopy> = {
  close_unpaid: {
    button: "Close as unpaid",
    title: "Close this payment as unpaid?",
    description: (provider) => `Look in ${provider} first to make sure the customer wasn’t charged. Closing ends the checkout and puts its stock back on sale. If a payment still arrives, it’s listed here and no order is created.`,
    variant: "danger",
    done: "Checkout closed", // The answer can also be a wrong amount, which the list then shows.
    failed: "Couldn’t close the payment"
  },
  late_payment_handled: {
    button: "Mark as handled",
    title: "Mark this payment as handled?",
    description: (provider) => `Do this once you’ve refunded the customer in ${provider} or settled it with them. The payment then leaves this list for good. This doesn’t refund anything.`,
    variant: "primary",
    done: "Payment marked as handled",
    failed: "Couldn’t mark the payment as handled"
  }
};

/** The customer may well have paid a wrong amount, so closing doesn't wait for proof that they didn't. */
const closeMismatch: DecisionCopy = {
  ...decisions.close_unpaid,
  button: "Close checkout",
  title: "Close this checkout?",
  description: (provider) => `Closing puts its stock back on sale and creates no order. If the customer paid, the payment stays on this list so that you can refund it in ${provider}.`,
  failed: "Couldn’t close the checkout"
};

const copyFor = (attempt: RecoveryAttempt, decision: PaymentDecision) =>
  decision === "close_unpaid" && attempt.issue === "mismatch" ? closeMismatch : decisions[decision];

function QueueItem({ attempt, disabled, onDecide }: { attempt: RecoveryAttempt; disabled: boolean; onDecide: (decision: PaymentDecision) => void }) {
  const { checks, createdAt, id, nextCheck, provider, reference } = attempt;
  const { problem, title } = describeAttempt(attempt);
  const decision = decisionFor(attempt);
  return (
    <li className="flex flex-col gap-1.5 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <span className="font-medium">{title}</span>
        <time className="text-cms-muted" dateTime={createdAt}>{timestamp.format(new Date(createdAt))}</time>
      </div>
      {problem ? <p className="m-0 leading-relaxed text-cms-danger">{problem}</p> : null}
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-cms-muted">
        <dt>{providerName(provider)} reference</dt>
        <dd className="m-0 min-w-0 wrap-anywhere">{reference ? <code className="select-all text-cms-text">{reference}</code> : "Not known"}</dd>
        <dt>Checkout ID</dt>
        <dd className="m-0 min-w-0 wrap-anywhere"><code className="select-all text-cms-text">{id}</code></dd>
        {nextCheck ? (
          <>
            <dt>Next check</dt>
            <dd className="m-0"><time dateTime={nextCheck}>{timestamp.format(new Date(nextCheck))}</time> ({checks} so far)</dd>
          </>
        ) : null}
      </dl>
      {decision ? (
        <div className="mt-1 flex justify-end">
          <Button disabled={disabled} onClick={() => onDecide(decision)}>{copyFor(attempt, decision).button}</Button>
        </div>
      ) : null}
    </li>
  );
}

/**
 * The shop's unsettled payments. They settle by themselves; a person only
 * closes one the customer never paid, or marks one paid too late as handled.
 * `quiet` shows nothing until there is a payment, for a shop that is switched off.
 */
export function PaymentRecovery({ quiet = false }: { quiet?: boolean }) {
  const { apiFetch, backend } = useCmsConnection();
  const { actions } = useWorkspace();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<RecoveryQueue | "error" | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [found, setFound] = useState(false);
  const [asking, setAsking] = useState<{ attempt: RecoveryAttempt; decision: PaymentDecision } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const decided = useRef(false);

  useEffect(() => {
    if (backend.name !== "rest") return;
    const controller = new AbortController();
    void apiFetch<RecoveryQueue>(siteApiPaths.recovery(), { signal: controller.signal }).then(
      (queue) => {
        if (controller.signal.aborted) return;
        setResult(queue);
        if (queue.available && queue.attempts.length) setFound(true);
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

  async function decide({ attempt, decision }: { attempt: RecoveryAttempt; decision: PaymentDecision }) {
    const copy = copyFor(attempt, decision);
    setDeciding(true);
    try {
      await apiFetch(resolvePaymentPath, { method: "POST", body: JSON.stringify({ attemptId: attempt.id, action: decision }) });
      toast.push({ tone: "success", title: copy.done, duration: 4000 });
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === "payment_paid") {
        toast.push({ tone: "info", title: "The customer did pay", description: error.message, duration: 10000 });
        void actions.list.refresh();
      } else {
        toast.push({ tone: "error", emphasis: "tinted", title: copy.failed, description: refusalMessage(error) ?? serviceMessage(error) ?? RETRY_COPY });
      }
    } finally {
      setDeciding(false);
      refresh(); // Whatever happened, show what the server now holds.
    }
  }

  if (!result || (result !== "error" && !result.available) || (quiet && !found)) return null;
  const refreshButton = (
    <Button disabled={refreshing} onClick={refresh}>
      <ArrowsClockwiseIcon aria-hidden="true" size={13} />
      {refreshing ? "Refreshing…" : "Refresh"}
    </Button>
  );
  const problem = <p className="m-0 text-ui text-cms-danger" role="alert">Payment checks couldn’t load. Refresh to try again.</p>;
  if (result === "error" && !open) return <Bar end={refreshButton} start={problem} />;
  const queue = result === "error" ? null : result;
  const summary = queue && queueSummary(queue);
  const askingCopy = asking && copyFor(asking.attempt, asking.decision);
  return (
    <>
      <Bar
        end={<Button onClick={() => { setOpen(true); refresh(); }}>Review payments</Button>}
        start={summary && (
          <div className={summary.attention ? "flex items-center gap-2 text-ui text-cms-danger" : "flex items-center gap-2 text-ui"}>
            {summary.attention ? <WarningIcon aria-hidden="true" size={14} /> : <ClockIcon aria-hidden="true" size={14} />}
            <span>{summary.text}</span>
          </div>
        )}
      />
      <Modal footer={refreshButton} onClose={() => setOpen(false)} open={open} title="Payments to review">
        <div className="outline-none" ref={list} tabIndex={-1}>
          {queue ? (
            <>
              <p className="m-0 leading-relaxed text-cms-muted">
                Payments are checked automatically, and an order is created once the provider confirms one.
                {queue.more ? " Showing the first 25." : ""}
              </p>
              {queue.attempts.length ? (
                <ul className="m-0 mt-3 list-none divide-y divide-cms-line rounded-cms-lg border border-cms-line-strong p-0">
                  {queue.attempts.map((attempt) => (
                    <QueueItem attempt={attempt} disabled={deciding} key={attempt.id} onDecide={(decision) => {
                      decided.current = false;
                      setAsking({ attempt, decision });
                      setConfirming(true);
                    }} />
                  ))}
                </ul>
              ) : <p className="mb-0 mt-3 font-medium">No open payments.</p>}
            </>
          ) : problem}
        </div>
      </Modal>
      {asking && askingCopy ? (
        <ConfirmDialog
          confirmLabel={askingCopy.button}
          confirmVariant={askingCopy.variant}
          description={askingCopy.description(providerName(asking.attempt.provider))}
          // The button that asked goes with its payment.
          finalFocus={() => decided.current ? list.current ?? true : true}
          onConfirm={() => {
            decided.current = true;
            void decide(asking);
          }}
          onOpenChange={setConfirming}
          open={confirming}
          title={askingCopy.title}
        />
      ) : null}
    </>
  );
}
