import type { ReactNode } from "react";

/** Label and value rows, the label in a fixed column (Address, Status, Publish status, Modified). */
export function FactList({ children }: { children: ReactNode }) {
  return <dl className="m-0 grid gap-2.5 text-ui">{children}</dl>;
}

export function Fact({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="grid grid-cols-[12.25rem_minmax(0,1fr)] items-center gap-3">
      <dt className="text-cms-muted">{label}</dt>
      <dd className="m-0 min-w-0 text-cms-text">{children}</dd>
    </div>
  );
}
