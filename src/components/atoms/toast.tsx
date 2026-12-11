/* eslint-disable react-refresh/only-export-components */
import { useEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { CheckCircle2, Info, Loader2, TriangleAlert, X, XCircle } from "lucide-react";
import { Toast } from "@base-ui/react/toast";
import { cn } from "../../lib/class-names";
import { Button } from "./button";
import { focusRing, popupSurfaceClass, type ButtonVariant } from "./styles";

export type ToastTone = "loading" | "success" | "error" | "warning" | "info";

/**
 * `neutral` (the default) is the plain surface with a tone-coloured icon, for
 * confirmations and progress. `tinted` fills the whole toast with the tone's
 * surface and line, like an inline alert, for failures that need attention.
 */
export type ToastEmphasis = "neutral" | "tinted";

export type ToastAction = {
  label: string;
  onClick: () => void;
  /**
   * The button's look. By default it matches the toast: a tinted error toast
   * gets the danger button (a neutral button reads as out of place on a red
   * toast); every other toast gets the normal one.
   */
  variant?: ButtonVariant;
};

export type ToastOptions = {
  tone?: ToastTone;
  title: string;
  description?: string;
  /** Auto-dismiss after this many ms. Omit to keep the toast until updated/dismissed. */
  duration?: number;
  /** Content under the description, e.g. the records a bulk action refused. */
  content?: ReactNode;
  /** Buttons under the content. They don't close the toast on their own. */
  actions?: ToastAction[];
  /** Runs when the toast closes: its close button, a swipe, or `dismiss`. */
  onClose?: () => void;
  emphasis?: ToastEmphasis;
};

type ToastData = { content?: ReactNode; actions?: ToastAction[]; emphasis?: ToastEmphasis };

type ToastApi = {
  push: (options: ToastOptions) => string;
  update: (id: string, options: ToastOptions) => void;
  dismiss: (id: string) => void;
};

const toneStyles: Record<ToastTone, { icon: ReactNode; accent: string; tinted: string }> = {
  loading: { icon: <Loader2 size={14} className="animate-spin" />, accent: "text-cms-pending", tinted: "border-cms-pending-line bg-cms-pending-surface" },
  success: { icon: <CheckCircle2 size={14} />, accent: "text-cms-success", tinted: "border-cms-success-line bg-cms-success-surface" },
  error: { icon: <XCircle size={14} />, accent: "text-cms-danger", tinted: "border-cms-danger-line bg-cms-danger-surface" },
  warning: { icon: <TriangleAlert size={14} />, accent: "text-cms-draft", tinted: "border-cms-draft-line bg-cms-draft-surface" },
  info: { icon: <Info size={14} />, accent: "text-cms-muted", tinted: "border-cms-pending-line bg-cms-pending-surface" }
};

function toneOf(type: string | undefined): ToastTone {
  return type && type in toneStyles ? (type as ToastTone) : "info";
}

// Tone maps onto Base UI's `type`, which drives the icon and accent below.
// `timeout: 0` keeps a toast up until it is updated or dismissed — the publish
// flow relies on that to move one toast through queued → building → deployed.
function toBaseOptions({ actions, content, description, duration, emphasis, onClose, title, tone }: ToastOptions) {
  return {
    title,
    description,
    type: tone ?? "info",
    timeout: duration ?? 0,
    priority: tone === "error" ? ("high" as const) : ("low" as const),
    data: { content, actions, emphasis } satisfies ToastData,
    // Only set when given, so an update that omits it keeps the original.
    ...(onClose ? { onClose } : {})
  };
}

/**
 * Base UI Toast, styled for the CMS. Toasts render bottom-right, over the
 * page rather than in its flow, so nothing shifts when one appears; they slide
 * in to be noticed and can be swiped away or dismissed with the close button.
 * Without a `duration` a toast stays until it is dismissed. Base UI puts the newest toast
 * first in the list, so the column is reversed to keep it nearest the corner.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  return (
    <Toast.Provider timeout={0} limit={4}>
      {children}
      <Toast.Portal>
        <Toast.Viewport className="pointer-events-none fixed bottom-3.5 right-3.5 z-100 flex w-80 max-w-viewport-tight flex-col-reverse gap-2">
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}

function ToastList() {
  const { toasts } = Toast.useToastManager();

  return toasts.map((toast) => {
    const tone = toneOf(toast.type);
    const data = toast.data as ToastData | undefined;
    const tinted = data?.emphasis === "tinted";

    return (
      <Toast.Root
        data-cms-toast=""
        key={toast.id}
        toast={toast}
        className={cn(
          // The surface without the popups' scale motion: toasts slide and fade.
          popupSurfaceClass,
          "pointer-events-auto flex items-start gap-2.5 px-3 py-2.5 text-ui",
          tinted && toneStyles[tone].tinted,
          // Opacity and translate only (compositor properties); never `transition-all`.
          "transition-[opacity,translate] duration-200 ease-out data-ending-style:opacity-0 data-starting-style:translate-y-2 data-starting-style:opacity-0"
        )}
      >
        <span className={cn("mt-px shrink-0", toneStyles[tone].accent)}>{toneStyles[tone].icon}</span>
        <div className="min-w-0 flex-1">
          <Toast.Title className={cn("m-0 font-semibold", tinted && toneStyles[tone].accent)} />
          {toast.description ? <Toast.Description className="m-0 mt-0.5 text-cms-muted" /> : null}
          {data?.content ? <div className="mt-1.5">{data.content}</div> : null}
          {data?.actions?.length ? (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {data.actions.map((action) => (
                <Button key={action.label} onClick={action.onClick} variant={action.variant ?? (tinted && tone === "error" ? "danger" : "normal")}>
                  {action.label}
                </Button>
              ))}
            </div>
          ) : null}
        </div>
        <Toast.Close
          aria-label="Dismiss notification"
          className={cn("shrink-0 rounded-cms-sm p-0.5 text-cms-subtle transition-colors hover:bg-cms-raised hover:text-cms-text", focusRing)}
        >
          <X size={13} />
        </Toast.Close>
      </Toast.Root>
    );
  });
}

/**
 * Push, update, and dismiss CMS toasts. The returned api is referentially
 * stable, so it is safe to list in effect dependency arrays.
 */
export function useToast(): ToastApi {
  // Base UI keeps add/update/close referentially stable, so the api below is too.
  const { add, close, update } = Toast.useToastManager();
  // Base UI's `update()` only merges fields onto an existing toast — it never
  // (re)schedules an auto-dismiss timer (those are only started in `add()`).
  // Track our own timer per toast id so an updated toast still auto-dismisses.
  const dismissTimersRef = useRef(new Map<string, number>());

  useEffect(() => {
    const dismissTimers = dismissTimersRef.current;

    return () => {
      dismissTimers.forEach((timer) => window.clearTimeout(timer));
      dismissTimers.clear();
    };
  }, []);

  return useMemo(() => {
    const clearScheduledDismiss = (id: string) => {
      const timer = dismissTimersRef.current.get(id);

      if (timer !== undefined) {
        window.clearTimeout(timer);
        dismissTimersRef.current.delete(id);
      }
    };

    return {
      push: (options) => add(toBaseOptions(options)),
      update: (id, options) => {
        clearScheduledDismiss(id);
        update(id, toBaseOptions(options));

        if (options.duration && options.duration > 0) {
          const timer = window.setTimeout(() => {
            dismissTimersRef.current.delete(id);
            close(id);
          }, options.duration);
          dismissTimersRef.current.set(id, timer);
        }
      },
      dismiss: (id) => {
        clearScheduledDismiss(id);
        close(id);
      }
    };
  }, [add, close, update]);
}
