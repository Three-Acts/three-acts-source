/* eslint-disable react-refresh/only-export-components */
import { useSyncExternalStore, type ReactNode } from "react";
import { Monitor } from "lucide-react";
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
  return (
    <>
      <div className="contents" inert={tooSmall}>
        {children}
      </div>
      {tooSmall ? (
        // Above toasts (z-100) too: nothing underneath can be used at this size.
        <div className="fixed inset-0 z-110 grid place-items-center bg-cms-bg/80 p-6 backdrop-blur-[2px]" data-viewport-barrier="">
          <div aria-describedby="viewport-barrier-text" aria-labelledby="viewport-barrier-title" aria-modal="true" className={`${popupSurfaceClass} grid max-w-80 justify-items-center gap-2 px-6 py-5 text-center`} role="alertdialog">
            <Monitor aria-hidden="true" className="mb-1 text-cms-muted" size={20} />
            <h2 className="m-0 text-ui-lg font-semibold text-cms-text" id="viewport-barrier-title">
              This window is too small for the CMS
            </h2>
            <p className="m-0 text-ui leading-5 text-cms-muted" id="viewport-barrier-text">
              Make it at least {MIN_VIEWPORT_WIDTH.toLocaleString("en-US")} px wide to keep editing. Nothing is lost while it’s covered.
            </p>
          </div>
        </div>
      ) : null}
    </>
  );
}
