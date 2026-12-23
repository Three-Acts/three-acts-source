import { useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type PointerEvent as ReactPointerEvent } from "react";
import { flushSync } from "react-dom";
import { cn } from "../../lib/class-names";
import { gapTop, landingIndex, rowShift, type RowBox } from "../../lib/row-drag";

type RowDragOptions = {
  /** The current order; focus stays with a moved row when it changes. */
  items: readonly unknown[];
  disabled?: boolean;
  onMove: (from: number, to: number) => void;
  /** Names a row in announcements. */
  rowLabel: (index: number) => string;
};

type Lift = { from: number; to: number; rows: RowBox[] };

/** How far a pointer moves before a press on a row becomes a drag. */
const THRESHOLD = 5;
/** Touch scrolls the page, so a finger holds still first. */
const HOLD = 250;
/** The lifted row leans sideways with the pointer, without leaving its list. */
const LEAN = 11;
const CONTROLS = "button, label, select, a, [role=switch], [data-row-extra]";

/**
 * Reorders rows by dragging them from anywhere that isn't a control, so rows
 * need no handle. The other rows make room and a line marks the place. Rows
 * are the `[data-drag-row]` children of `rootRef`. Text in a row can still be
 * selected once its input has focus. Alt with an arrow key moves the row that
 * has focus.
 */
export function useRowDrag({ disabled, items, onMove, rowLabel }: RowDragOptions) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [lift, setLift] = useState<Lift | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const stop = useRef<() => void>(undefined);
  const refocus = useRef<HTMLElement | null>(null);
  const rowElements = () => [...(rootRef.current?.querySelectorAll<HTMLElement>(":scope > [data-drag-row]") ?? [])];

  useEffect(() => () => stop.current?.(), []);
  // Moving a row takes focus from the control inside it.
  useLayoutEffect(() => {
    refocus.current?.focus({ preventScroll: true });
    refocus.current = null;
  }, [items]);

  function commit(from: number, to: number) {
    if (from === to) return;
    onMove(from, to);
    setAnnouncement(`Moved ${rowLabel(from)} to position ${to + 1} of ${items.length}.`);
  }

  function press(index: number, event: ReactPointerEvent<HTMLElement>) {
    const target = event.target as HTMLElement;
    if (disabled || items.length < 2 || event.button !== 0 || target.closest(CONTROLS) || target === document.activeElement) return;
    const row = event.currentTarget;
    const viewport = row.closest<HTMLElement>("[data-scroll-viewport]");
    const { clientX, clientY, pointerId, pointerType } = event;
    const startScroll = viewport?.scrollTop ?? 0;
    const pointer = { x: clientX, y: clientY };
    let current: Lift | null = null;
    let frame = 0;

    const place = () => {
      if (!current) return;
      const dy = pointer.y - clientY + (viewport?.scrollTop ?? 0) - startScroll;
      const dx = Math.max(-LEAN, Math.min(LEAN, pointer.x - clientX));
      row.style.transform = `translate(${dx}px, ${dy}px)`;
      const to = landingIndex(current.rows, index, dy);
      if (to !== current.to) setLift(current = { ...current, to });
    };
    const scroll = () => {
      if (viewport) {
        const { bottom, top } = viewport.getBoundingClientRect();
        const step = pointer.y < top + 32 && pointer.y < clientY ? -8 : pointer.y > bottom - 32 && pointer.y > clientY ? 8 : 0;
        if (step) {
          viewport.scrollBy(0, step);
          place();
        }
      }
      frame = requestAnimationFrame(scroll);
    };
    const begin = () => {
      const rows = rowElements().map(({ offsetHeight, offsetTop }) => ({ top: offsetTop, height: offsetHeight }));
      // The press may have put the caret in the row's name.
      if (document.activeElement instanceof HTMLElement && row.contains(document.activeElement)) document.activeElement.blur();
      window.getSelection()?.removeAllRanges();
      row.setPointerCapture(pointerId);
      setLift(current = { from: index, to: index, rows });
      frame = requestAnimationFrame(scroll);
    };
    const finish = (drop: boolean) => {
      window.clearTimeout(hold);
      cancelAnimationFrame(frame);
      controller.abort();
      stop.current = undefined;
      if (!current) return;
      const { from, to } = current;
      row.style.transform = "";
      // The rows settle in their new places in one frame, with nothing sliding back.
      flushSync(() => {
        setLift(null);
        if (drop) commit(from, to);
      });
      // The click that ends a drag isn't a click on the row's name.
      window.addEventListener("click", (click) => { click.preventDefault(); click.stopPropagation(); }, { capture: true, once: true, signal: AbortSignal.timeout(50) });
    };
    const controller = new AbortController();
    const { signal } = controller;
    const hold = pointerType === "touch" ? window.setTimeout(begin, HOLD) : undefined;
    stop.current?.();
    stop.current = () => finish(false);

    window.addEventListener("pointermove", (move) => {
      if (move.pointerId !== pointerId) return;
      pointer.x = move.clientX;
      pointer.y = move.clientY;
      if (current) return place();
      const across = Math.abs(pointer.x - clientX);
      const along = Math.abs(pointer.y - clientY);
      if (Math.max(across, along) < THRESHOLD) return;
      // Sideways is selecting text; a finger that moves early is scrolling.
      if (pointerType === "touch" || across > along) return finish(false);
      begin();
      place();
    }, { signal });
    window.addEventListener("pointerup", (up) => { if (up.pointerId === pointerId) finish(true); }, { signal });
    window.addEventListener("pointercancel", (cancel) => { if (cancel.pointerId === pointerId) finish(false); }, { signal });
    window.addEventListener("keydown", (key) => {
      if (key.key !== "Escape" || !current) return;
      key.preventDefault();
      key.stopPropagation();
      finish(false);
    }, { capture: true, signal });
    row.addEventListener("touchmove", (touch) => { if (current) touch.preventDefault(); }, { passive: false, signal });
  }

  function rowProps(index: number): HTMLAttributes<HTMLElement> {
    const lifted = lift?.from === index;
    return {
      ...{ "data-drag-row": "" },
      className: cn("relative", lift && (lifted ? "z-10 cursor-grabbing select-none" : "transition-transform duration-150 ease-out motion-reduce:transition-none")),
      // The lifted row follows the pointer; its transform is written on every move, not rendered.
      ...(lift && !lifted ? { style: { transform: `translateY(${rowShift(lift.rows, lift.from, lift.to, index)}px)` } } : {}),
      onPointerDown: (event) => press(index, event),
      onKeyDown: (event) => {
        const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
        if (!step || !event.altKey || disabled) return;
        event.preventDefault();
        const to = index + step;
        if (to < 0 || to >= items.length) return;
        refocus.current = document.activeElement as HTMLElement | null;
        commit(index, to);
      }
    };
  }

  return {
    rootRef,
    rowProps,
    announcement,
    lifted: lift?.from ?? null,
    /** The gap waiting for the lifted row, from the top of the list. */
    gap: lift ? { top: gapTop(lift.rows, lift.from, lift.to), height: lift.rows[lift.from].height } : null
  };
}
