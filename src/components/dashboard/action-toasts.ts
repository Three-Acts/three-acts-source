import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { ApiRequestError } from "@three-acts/sdk";
import { useToast } from "../atoms";

export const RETRY_COPY = "Check your connection and try again.";
export const KEPT_COPY = "Check your connection and try again. What you entered is kept.";

/**
 * A refusal the server explains, such as the last admin of a workspace or a
 * person who already left. Trying again won't change it, so its toast has no
 * Try again; a dropped connection or a server fault isn't one.
 */
export function refusalMessage(error: unknown): string | undefined {
  if (!(error instanceof ApiRequestError) || error.kind === "network" || error.status === undefined) return undefined;
  return error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429 ? error.message : undefined;
}

/** Trying again can help, and the API says what to put right first, such as which hosting provider refused. */
export function serviceMessage(error: unknown): string | undefined {
  return error instanceof ApiRequestError && error.kind === "api" && error.status === 503 && error.code !== "unavailable" ? error.message : undefined;
}

/**
 * Toasts for the dashboard's actions. A failure stays up, tinted, with Try
 * again, until it's retried, closed or the same action succeeds; failing
 * again replaces it, so there's only ever one per action.
 */
export function useActionToasts(retryScope?: string) {
  const toast = useToast();
  const failures = useRef(new Map<string, { id: string; retryable: boolean }>());
  // Retrying invokes the original callback. Retire it on access changes,
  // including failures of requests still in flight at the time of the change.
  const grant = useMemo(() => ({ retryScope }), [retryScope]);
  const scope = useRef<typeof grant | undefined>(grant);
  useLayoutEffect(() => {
    scope.current = grant;
    const shown = failures.current;
    return () => {
      scope.current = undefined;
      // A refusal explains what just happened and offers no action. Leave
      // that explanation readable when the fresh role arrives immediately.
      for (const { id, retryable } of shown.values()) if (retryable) toast.dismiss(id);
      shown.clear();
    };
  }, [grant, toast]);

  const settled = useCallback((title: string) => {
    const id = failures.current.get(title)?.id;
    if (id) toast.dismiss(id);
    failures.current.delete(title);
  }, [toast]);

  const failure = useCallback((title: string, retry: () => void, description = RETRY_COPY) => {
    if (scope.current !== grant) return;
    settled(title);
    const id = toast.push({
      tone: "error",
      emphasis: "tinted",
      title,
      description,
      actions: [{ label: "Try again", onClick: () => {
        if (scope.current !== grant) return;
        settled(title);
        retry();
      } }],
      onClose: () => failures.current.delete(title)
    });
    failures.current.set(title, { id, retryable: true });
  }, [settled, toast, grant]);

  /** A failed action: the server's reason when it refused, otherwise Try again. */
  const failed = useCallback((title: string, error: unknown, retry: () => void, description = RETRY_COPY) => {
    const refusal = refusalMessage(error);
    if (!refusal) return failure(title, retry, serviceMessage(error) ?? description);
    settled(title);
    const id = toast.push({ tone: "error", emphasis: "tinted", title, description: refusal, duration: 8000, onClose: () => {
      if (failures.current.get(title)?.id === id) failures.current.delete(title);
    } });
    failures.current.set(title, { id, retryable: false });
  }, [failure, settled, toast]);

  return useMemo(() => ({ toast, settled, failure, failed }), [toast, settled, failure, failed]);
}
