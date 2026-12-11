import type { MouseEvent } from "react";

/** Moves within the dashboard. `replace` swaps the current history entry, e.g. after the workspace's own address changed. */
export type Navigate = (href: string, options?: { replace?: boolean }) => void;

/**
 * An `<a>`'s click handler that keeps a plain click inside the dashboard
 * (history, no reload) and leaves modified clicks — new tab, new window — to
 * the browser.
 */
export function linkClick(href: string, navigate: Navigate) {
  return (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(href);
  };
}

/**
 * Asked before the dashboard moves away from a tab. Returns true to hold the
 * move (the tab asks first) and calls `proceed` if the person goes ahead.
 */
export type LeaveGuard = (proceed: () => void) => boolean;
