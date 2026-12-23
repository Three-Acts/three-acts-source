import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiRequestError } from "@three-acts/sdk";
import { useToast } from "../components/atoms";
import { RETRY_COPY, refusalMessage, useActionToasts } from "../components/dashboard/action-toasts";
import { useCmsConnection } from "../cms/backend-context";
import { listOrder, noPayments, restOrderPayments, type DecisionCopy, type OrderPayments, type PaymentList, type RecoveryAttempt } from "../cms/payment-recovery";
import { useWorkspace, useWorkspaceState } from "../workspace";

/** How often an open payment is looked at again: the customer may be paying it right now. */
const CHECK_EVERY = 30_000;
const LOAD_FAILED = "Couldn’t load unsettled payments";
const isApiError = (error: unknown): error is ApiRequestError => error instanceof ApiRequestError && error.kind === "api";

/** Why a decision failed. The API's own words are only for people when it refuses someone. */
function failureCopy(error: unknown): string {
  if (!isApiError(error)) return RETRY_COPY;
  if (error.status === 403) return refusalMessage(error) ?? RETRY_COPY;
  if (error.code === "payment_credentials_changed") return "The payment couldn’t be checked. Contact whoever looks after the website.";
  return "Try again in a moment.";
}

/**
 * The payments that have no order yet, for the top of Orders. They usually
 * settle by themselves, so the list is read again when someone opens one,
 * decides about one, or comes back to the tab. When a payment has settled
 * meanwhile the orders are read again too, as one of them may be new.
 */
export function useOrderPayments(enabled: boolean) {
  const { apiFetch, backend, workspace } = useCmsConnection();
  const { actions, store, views } = useWorkspace();
  const paymentId = useWorkspaceState((state) => state.session.paymentId);
  const toast = useToast();
  const loadToast = useActionToasts(String(enabled));
  const workspaceKey = workspace?.key ?? "";
  const client = useMemo<Promise<OrderPayments>>(() => backend.name === "mock"
    ? import("../cms/mock-order-payments").then((module) => module.createMockOrderPayments(workspaceKey))
    : Promise.resolve(restOrderPayments(apiFetch)), [apiFetch, backend.name, workspaceKey]);
  const [queue, setQueue] = useState<PaymentList>(noPayments);
  const shown = useRef(noPayments);
  const latest = useRef(0);
  const deciding = useRef(false);
  const failureToast = useRef<string | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);

  const show = useCallback((next: PaymentList) => {
    shown.current = next;
    setQueue(next);
  }, []);

  /** Reads the list. Nothing when a newer read, or leaving Orders, overtook this one. */
  const load = useCallback(async () => {
    const request = ++latest.current;
    const next = await (await client).list();
    return request === latest.current ? { ...next, attempts: listOrder(next.attempts) } : undefined;
  }, [client]);

  const refreshOrders = useCallback(() => {
    void actions.list.refresh();
  }, [actions]);

  /** Shows a list the open payment may have left; then its panel closes and the next row takes the focus. */
  const showWithout = useCallback((next: PaymentList): boolean => {
    const { paymentId: open } = store.get().session;
    const before = shown.current.attempts;
    show(next);
    if (!open || next.attempts.some(({ id }) => id === open)) return false;
    const index = before.findIndex(({ id }) => id === open);
    const neighbour = next.attempts[Math.min(Math.max(index, 0), next.attempts.length - 1)] ?? views.list(store.get()).filteredRecords[0];
    const focused = document.activeElement;
    actions.session.select(null);
    // Only when the person was in the panel: never pull them out of something else.
    const inPanel = focused === document.body || focused?.closest("#record-editor, [role=alertdialog]");
    actions.session.setReturnFocus(inPanel ? neighbour?.id ?? null : null);
    return true;
  }, [actions, show, store, views]);

  const refresh = useCallback(async () => {
    if (deciding.current) return;
    const before = shown.current.attempts;
    const next = await load();
    if (!next || deciding.current) return;
    const closed = showWithout(next);
    if (before.some(({ id }) => !next.attempts.some((payment) => payment.id === id))) refreshOrders();
    // A payment can also drop off the end of a long list; then it isn't known to be settled.
    if (closed && !next.more && !next.hidden) {
      toast.push({ tone: "info", title: "This payment has been settled", description: "If the customer paid, their order is in the list.", duration: 8000 });
    }
  }, [load, refreshOrders, showWithout, toast]);

  /** Leaving Orders closes its payment: by the time someone is back it may have settled. */
  const leave = useCallback(() => {
    latest.current++;
    show(noPayments);
    if (!store.get().session.paymentId) return;
    actions.session.select(null);
    actions.session.setReturnFocus(null);
  }, [actions, show, store]);

  useEffect(() => {
    if (!enabled) return;
    refresh().then(
      () => loadToast.settled(LOAD_FAILED),
      () => loadToast.failure(LOAD_FAILED, () => setAttempt((current) => current + 1))
    );
    return leave;
  }, [attempt, enabled, leave, loadToast, refresh]);

  useEffect(() => {
    if (!enabled) return;
    // What's on screen stays when one of these fails; the next one catches up.
    const check = () => {
      if (document.visibilityState === "visible") refresh().catch(() => undefined);
    };
    document.addEventListener("visibilitychange", check);
    if (paymentId) check();
    const timer = paymentId ? window.setInterval(check, CHECK_EVERY) : undefined;
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.clearInterval(timer);
    };
  }, [enabled, paymentId, refresh]);

  const decide = useCallback(async ({ id }: RecoveryAttempt, { action, done, failed }: DecisionCopy) => {
    if (failureToast.current) toast.dismiss(failureToast.current);
    deciding.current = true;
    let paid = false;
    try {
      await (await client).resolve(id, action);
    } catch (error) {
      paid = isApiError(error) && error.code === "payment_paid";
      if (!paid) {
        deciding.current = false;
        // Someone else, or the payment itself, may have been quicker. Then the refreshed list says so.
        if (isApiError(error)) await refresh().catch(() => undefined);
        const { attempts, hidden } = shown.current;
        if (!hidden && !attempts.some((payment) => payment.id === id)) return;
        failureToast.current = toast.push({ tone: "error", emphasis: "tinted", title: failed, description: failureCopy(error) });
        return;
      }
    }
    // The decision stands even if the list can't be read: leave this payment out until it can.
    const next = await load().catch(() => ({ ...shown.current, attempts: shown.current.attempts.filter((payment) => payment.id !== id) }));
    deciding.current = false;
    // A closed checkout can stay on the list, when its payment still has to be refunded.
    if (next) showWithout(next);
    if (paid) {
      refreshOrders();
      toast.push({ tone: "info", title: "The customer did pay", description: "Nothing was closed. Their order is in the list.", duration: 10_000 });
    } else {
      toast.push({ tone: "success", title: done, duration: 4000 });
    }
  }, [client, load, refresh, refreshOrders, showWithout, toast]);

  return { ...(enabled ? queue : noPayments), decide };
}
