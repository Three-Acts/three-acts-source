import { useEffect, useRef, useState, type ButtonHTMLAttributes } from "react";

/** The row being dragged and where it would land. */
export type SortDrag = { from: number; to: number };

type SortableOptions = {
  /** The current order; focus follows a moved row when it changes. */
  items: readonly unknown[];
  onMove: (from: number, to: number) => void;
  disabled?: boolean;
  /** Names a row in the handle label and announcements, e.g. "Results row". */
  rowLabel?: (index: number) => string;
};

/**
 * Pointer dragging (mouse, pen and touch) and keyboard sorting share one
 * commit. Rows are the `[data-sort-row]` children of `rootRef`; each row's
 * handle spreads `handleProps(index)`. While dragging, `drag` says which row
 * is lifted and where it would land.
 */
export function useSortable({ items, onMove, disabled, rowLabel = (index) => `item ${index + 1}` }: SortableOptions) {
  const rootRef = useRef<HTMLDivElement>(null);
  const pointerY = useRef(0);
  const gesture = useRef<{ from: number; to: number; y: number; moved: boolean } | null>(null);
  const [drag, setDrag] = useState<SortDrag | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const focusIndex = useRef<number | null>(null);
  const rows = () => [...(rootRef.current?.querySelectorAll<HTMLElement>(":scope > [data-sort-row]") ?? [])];
  const scroller = () => rootRef.current?.closest("[data-scroll-viewport]") ?? null;

  useEffect(() => {
    if (focusIndex.current === null) return;
    rows()[focusIndex.current]?.querySelector<HTMLButtonElement>("[data-sort-handle]")?.focus({ preventScroll: true });
    focusIndex.current = null;
  }, [items]);

  /** Lands the gesture on the row whose middle is nearest the pointer. */
  function nearest(current: NonNullable<typeof gesture.current>, clientY: number) {
    let distance = Infinity;
    rows().forEach((row, index) => {
      const box = row.getBoundingClientRect();
      const next = Math.abs(clientY - (box.top + box.height / 2));
      if (next < distance) { distance = next; current.to = index; }
    });
  }

  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    let frame: number;
    const tick = () => {
      const current = gesture.current;
      const viewport = scroller();
      if (!current || !viewport) return;
      const bounds = viewport.getBoundingClientRect();
      const delta = pointerY.current < bounds.top + 32 && pointerY.current < current.y ? -10 : pointerY.current > bounds.bottom - 32 && pointerY.current > current.y ? 10 : 0;
      if (delta) {
        viewport.scrollBy(0, delta);
        nearest(current, pointerY.current);
        setDrag((previous) => previous?.to === current.to ? previous : { from: current.from, to: current.to });
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // `nearest` and `scroller` read refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging]);

  function commit(from: number, to: number) {
    if (from === to) return;
    focusIndex.current = to;
    onMove(from, to);
    setAnnouncement(`Moved ${rowLabel(from)} to position ${to + 1} of ${items.length}.`);
    // Swapping two equal values leaves `items` as it was, so the effect never
    // runs: drop the request rather than let a later edit move focus.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (focusIndex.current === to) focusIndex.current = null;
    }));
  }

  function handleProps(index: number): ButtonHTMLAttributes<HTMLButtonElement> {
    return {
      "aria-label": `Drag ${rowLabel(index)} to reorder`,
      "aria-description": "Drag to a new position. Use Arrow Up or Arrow Down, Home or End to reorder with the keyboard.",
      ...{ "data-sort-handle": "" },
      disabled,
      style: { touchAction: "none", cursor: disabled ? undefined : "grab" },
      onKeyDown(event) {
        const to = event.key === "ArrowUp" ? Math.max(0, index - 1) : event.key === "ArrowDown" ? Math.min(items.length - 1, index + 1) : event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : null;
        if (disabled || to === null) return;
        event.preventDefault();
        commit(index, to);
      },
      onPointerDown(event) {
        if (disabled || event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        gesture.current = { from: index, to: index, y: event.clientY, moved: false };
      },
      onPointerMove(event) {
        const current = gesture.current;
        if (!current) return;
        if (Math.abs(event.clientY - current.y) < 4 && !current.moved) return;
        current.moved = true;
        pointerY.current = event.clientY;
        nearest(current, event.clientY);
        setDrag({ from: current.from, to: current.to });
      },
      onPointerUp(event) {
        const current = gesture.current;
        gesture.current = null;
        setDrag(null);
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        if (current?.moved) commit(current.from, current.to);
      },
      onPointerCancel() { gesture.current = null; setDrag(null); }
    };
  }

  return { rootRef, drag, announcement, handleProps };
}
