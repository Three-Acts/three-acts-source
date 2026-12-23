import { Component, Suspense, type ReactNode } from "react";
import { cn } from "../../lib/class-names";
import { Button } from "./button";

type ErrorBoundaryProps = {
  children: ReactNode;
  className?: string;
  /** A change (another screen, another record) tries again. */
  resetKey?: unknown;
  /** Nothing else is left on screen, so what was typed went with it. */
  root?: boolean;
};

/**
 * Stands in for a part of the screen that crashed or whose code wouldn't load
 * (an open tab after a new release). It never reloads by itself: the rest of
 * the app may be holding unsaved work, and the browser asks before leaving it.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(previous: ErrorBoundaryProps) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const { className, root } = this.props;
    return (
      <div className={cn("grid min-w-0 flex-1 place-content-center justify-items-center gap-2 p-8 text-center text-ui text-cms-muted", root && "min-h-dvh", className)} role="alert">
        <p className="m-0 font-medium text-cms-text">Something went wrong here</p>
        <p className="m-0 max-w-90">
          A new version of the CMS may have been released. Reload to carry on.
          {root ? " Changes that weren’t saved may be lost." : " If anything is unsaved, your browser asks before leaving."}
        </p>
        <Button onClick={() => window.location.reload()}>Reload</Button>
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
