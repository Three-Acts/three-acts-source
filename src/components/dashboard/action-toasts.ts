import { useCallback, useMemo, useRef } from "react";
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

/**
 * Toasts for the dashboard's actions. A failure stays up, tinted, with Try
 * again, until it's retried, closed or the same action succeeds; failing
 * again replaces it, so there's only ever one per action.
 */
export function useActionToasts() {
  const toast = useToast();
  const failures = useRef(new Map<string, string>());

  const settled = useCallback((title: string) => {
    const id = failures.current.get(title);
    if (id) toast.dismiss(id);
    failures.current.delete(title);
  }, [toast]);

  const failure = useCallback((title: string, retry: () => void, description = RETRY_COPY) => {
    settled(title);
    const id = toast.push({
      tone: "error",
      emphasis: "tinted",
      title,
      description,
      actions: [{ label: "Try again", onClick: () => {
        settled(title);
        retry();
      } }],
      onClose: () => failures.current.delete(title)
    });
    failures.current.set(title, id);
  }, [settled, toast]);

  /** A failed action: the server's reason when it refused, otherwise Try again. */
  const failed = useCallback((title: string, error: unknown, retry: () => void, description = RETRY_COPY) => {
    const refusal = refusalMessage(error);
    if (!refusal) return failure(title, retry, description);
    settled(title);
    const id = toast.push({ tone: "error", emphasis: "tinted", title, description: refusal, onClose: () => failures.current.delete(title) });
    failures.current.set(title, id);
  }, [failure, settled, toast]);

  return useMemo(() => ({ toast, settled, failure, failed }), [toast, settled, failure, failed]);
}
