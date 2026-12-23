/* eslint-disable react-refresh/only-export-components */
import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MonitorIcon } from "@phosphor-icons/react";
import { isEditorLocked } from "../../auth/editor-lock";
import { popupSurfaceClass } from "./styles";

/**
 * The CMS has no narrow layouts. Below this width a barrier covers the site
 * screens: the UI stays visible underneath, dimmed and inert, and a centred
 * note says the window is too small.
 */
export const MIN_VIEWPORT_WIDTH = 1024;

const QUERY = `(max-width: ${MIN_VIEWPORT_WIDTH - 1}px)`;

function subscribe(onChange: () => void) {
  const query = window.matchMedia(QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function useBelowMinimumViewport(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
}

/** Wraps a screen; below {@link MIN_VIEWPORT_WIDTH} its content becomes inert under a translucent barrier. */
export function ViewportBarrier({ children }: { children: ReactNode }) {
  const tooSmall = useBelowMinimumViewport();
  const screen = useRef<HTMLDivElement>(null);
  const warning = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const content = screen.current;
    const dialog = warning.current;
    if (!tooSmall || !content || !dialog) return;
    let previous: HTMLElement | undefined;
    const cover = () => {
      if (isEditorLocked() || dialog.open) return;
      const active = document.activeElement;
      if (!previous && active instanceof HTMLElement && active !== document.body && !dialog.contains(active)) previous = active;
      // Native modality covers menus and toasts portalled outside the editor.
      dialog.showModal();
      content.inert = true;
    };
    const release = () => dialog.close();
    const blockShortcuts = (event: KeyboardEvent) => {
      if (!dialog.open || isEditorLocked()) return;
      if (event.key === "Tab" || event.key === "Escape" || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s")) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    cover();
    window.addEventListener("keydown", blockShortcuts, true);
    window.addEventListener("editor-session-locked", release);
    window.addEventListener("editor-session-restored", cover);
    return () => {
      window.removeEventListener("keydown", blockShortcuts, true);
      window.removeEventListener("editor-session-locked", release);
      window.removeEventListener("editor-session-restored", cover);
      content.inert = false;
      dialog.close();
      if (isEditorLocked()) return;
      if (previous?.isConnected && !previous.closest("[inert], [hidden], [aria-hidden=true]") && !previous.matches(":disabled")) {
        previous.focus({ preventScroll: true });
        if (document.activeElement === previous) return;
      }
      const fallback = content.querySelector<HTMLElement>("[data-record-heading]") ?? content.querySelector<HTMLElement>("h1") ?? content.querySelector<HTMLElement>("main");
      if (fallback) {
        if (!fallback.hasAttribute("tabindex")) fallback.tabIndex = -1;
        fallback.focus();
      }
    };
  }, [tooSmall]);

  return (
    <>
      <div className="contents" ref={screen}>
        {children}
      </div>
      {tooSmall ? createPortal(
        <dialog
          aria-describedby="viewport-barrier-text"
          aria-labelledby="viewport-barrier-title"
          aria-modal="true"
          className={`${popupSurfaceClass} m-auto max-w-80 px-6 py-5 text-center text-cms-text backdrop:bg-cms-bg/80 backdrop:backdrop-blur-[2px]`}
          data-viewport-barrier=""
          onCancel={(event) => event.preventDefault()}
          ref={warning}
          role="alertdialog"
        >
          <div className="grid justify-items-center gap-2">
            <MonitorIcon aria-hidden="true" className="mb-1 text-cms-muted" size={20} />
            <h2 className="m-0 text-ui-lg font-semibold text-cms-text" id="viewport-barrier-title">
              This window is too small for the CMS
            </h2>
            <p className="m-0 text-ui leading-5 text-cms-muted" id="viewport-barrier-text">
              Make it at least {MIN_VIEWPORT_WIDTH.toLocaleString("en-US")} px wide, or zoom out, to keep editing. Nothing is lost while it’s covered.
            </p>
          </div>
        </dialog>,
        document.body
      ) : null}
    </>
  );
}
