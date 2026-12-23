import { Component, lazy, Suspense, type ComponentProps, type ComponentType, type ReactNode } from "react";
import { cn } from "../../lib/class-names";
import { Button } from "./button";

/** Errors that mean code didn't arrive, as opposed to a part that crashed. */
const loadFailures = new WeakSet<object>();
/** `lazy` keeps a failed download for good: these are asked for again once the failure is shown. */
const failedLoads = new Set<() => void>();

/** `React.lazy` that can be fetched again after a failed download. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any, react-refresh/only-export-components -- the constraint React.lazy itself declares; it shares the boundary's state
export function retryLazy<T extends ComponentType<any>>(load: () => Promise<{ default: T }>): ComponentType<ComponentProps<T>> {
  let Current: ComponentType<ComponentProps<T>>;
  const renew = () => {
    Current = lazy(() => {
      const loading = load();
      loading.then(undefined, (error: unknown) => {
        if (error instanceof Object) loadFailures.add(error);
        failedLoads.add(renew);
      });
      return loading;
    }) as unknown as ComponentType<ComponentProps<T>>;
  };
  renew();
  return function Retried(props: ComponentProps<T>) {
    return <Current {...props} />;
  };
}

type ErrorBoundaryProps = {
  children: ReactNode;
  className?: string;
  /** A change (another screen, another record) tries again. */
  resetKey?: unknown;
  /** Nothing else is left on screen. */
  root?: boolean;
  /** What was typed in here is held outside, so it outlives a crash of this part. */
  keepsDraft?: boolean;
  /** For a part laid over the screen (a dialog, an import): a way to put it away. */
  onClose?: () => void;
};

type BoundaryState = { error: unknown; failed: boolean; retried: boolean; closed: boolean };

const WORKING: BoundaryState = { error: null, failed: false, retried: false, closed: false };

/** A replaced part takes focus with it: put it on the message, never pull it from somewhere else. */
function takeLostFocus(message: HTMLElement | null) {
  if (message && (document.activeElement === document.body || document.activeElement === message.parentElement)) message.focus({ preventScroll: true });
}

/**
 * Stands in for a part of the screen that crashed or whose code wouldn't load
 * (offline, or an open tab after a new release). It can be tried again, and it
 * never reloads by itself.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, BoundaryState> {
  state = WORKING;

  static getDerivedStateFromError(error: unknown) {
    return { error, failed: true };
  }

  componentDidCatch() {
    failedLoads.forEach((renew) => renew());
    failedLoads.clear();
  }

  componentDidUpdate(previous: ErrorBoundaryProps) {
    if (previous.resetKey !== this.props.resetKey && (this.state.failed || this.state.closed || this.state.retried)) this.setState(WORKING);
  }

  /** The button goes with the message: leave focus where the part was, or will appear. */
  private keepFocus(button: HTMLElement) {
    const home = button.closest<HTMLElement>("[data-failed-part]")?.parentElement;
    if (home) {
      if (!home.hasAttribute("tabindex")) home.tabIndex = -1;
      home.focus({ preventScroll: true });
    }
  }

  private retry = (button: HTMLElement) => {
    this.keepFocus(button);
    this.setState({ ...WORKING, retried: true });
  };

  private close = (button: HTMLElement) => {
    this.keepFocus(button);
    this.props.onClose?.();
    this.setState({ closed: true });
  };

  render() {
    if (this.state.closed) return null;
    if (!this.state.failed) return this.props.children;
    const { className, keepsDraft, onClose, root } = this.props;
    const notLoaded = this.state.error instanceof Object && loadFailures.has(this.state.error);
    return (
      <div className={cn("grid min-w-0 flex-1 place-content-center justify-items-center gap-2 p-8 text-center text-ui text-cms-muted", root && "min-h-dvh", className)} data-failed-part="" ref={takeLostFocus} role="alert" tabIndex={-1}>
        <p className="m-0 font-medium text-cms-text">{notLoaded ? "This part couldn’t load" : "Something went wrong here"}</p>
        <p className="m-0 max-w-90">
          {notLoaded
            ? this.state.retried
              ? "It still couldn’t load. Reload to carry on."
              : "Check your connection and try again. If the CMS has just been updated, reload to get the new version."
            : `${keepsDraft && !root ? "Your changes are kept." : "Changes that weren’t saved may be lost."} Try again, or reload to carry on.`}
        </p>
        <div className="flex gap-2">
          <Button onClick={(event) => this.retry(event.currentTarget)}>Try again</Button>
          <Button onClick={() => window.location.reload()}>Reload</Button>
          {onClose ? <Button onClick={(event) => this.close(event.currentTarget)}>Close</Button> : null}
        </div>
      </div>
    );
  }
}

/** Where lazily loaded code appears: its placeholder while it loads, and a way out when it can't. */
export function LazyArea({ fallback, ...props }: Omit<ErrorBoundaryProps, "root"> & { fallback: ReactNode }) {
  return (
    <ErrorBoundary {...props}>
      <Suspense fallback={fallback}>{props.children}</Suspense>
    </ErrorBoundary>
  );
}
