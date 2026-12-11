import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useSortable } from "./use-sortable";

type Props<T> = {
  items: readonly T[];
  getKey: (item: T, index: number) => string;
  onMove: (from: number, to: number) => void;
  disabled?: boolean;
  renderItem: (item: T, index: number, handleProps: ButtonHTMLAttributes<HTMLButtonElement>) => ReactNode;
};

/** A plain sortable stack: each item renders its own handle from `handleProps`. */
export function SortableList<T>({ items, getKey, onMove, disabled, renderItem }: Props<T>) {
  const { rootRef, drag, announcement, handleProps } = useSortable({ items, onMove, disabled });
  return <div className="grid min-w-0 gap-1" ref={rootRef}>
    <span className="sr-only" role="status" aria-live="polite">{announcement}</span>
    {items.map((item, index) => <div key={getKey(item, index)} data-sort-row="" className={`min-w-0 rounded-cms ${drag?.from === index ? "opacity-50" : ""} ${drag && drag.to === index && drag.from !== index ? "ring-1 ring-cms-accent" : ""}`}>
      {renderItem(item, index, handleProps(index))}
    </div>)}
  </div>;
}
