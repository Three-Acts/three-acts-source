import { useLayoutEffect, useRef, type ReactElement, type ReactNode } from "react";
import { DashboardIcon, type DashboardIconName } from "./dashboard-icon";

type EmptyStateProps = {
  action?: ReactNode;
  description: ReactNode;
  /** A dashboard icon by name, or a 16px Phosphor icon. */
  icon: DashboardIconName | ReactElement;
  title: string;
};

/** Where a directory has nothing to show: first run, no access, no matches, or a failed load. */
export function EmptyState({ action, description, icon, title }: EmptyStateProps) {
  // Retrying or clearing a search takes the whole block away, and its button's focus with it.
  const block = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = block.current;
    return () => {
      const main = element?.closest("main");
      if (!main || !element?.contains(document.activeElement)) return;
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) (main.querySelector("h1") ?? main).focus();
      });
    };
  }, []);

  return (
    <div ref={block} className="flex w-full flex-col items-center gap-3 rounded-cms-lg border border-dashed border-cms-line-strong px-4 py-12 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-cms-raised text-cms-muted">
        {typeof icon === "string" ? <DashboardIcon name={icon} /> : icon}
      </span>
      <div className="flex flex-col items-center gap-1">
        <h2 className="m-0 text-ui-lg font-semibold text-cms-text">{title}</h2>
        <p className="m-0 max-w-90 text-ui text-cms-muted">{description}</p>
      </div>
      {/* The row keeps its height without an action, so every empty state is the same size. */}
      <div className="flex min-h-control-sm items-center gap-1.5">{action}</div>
    </div>
  );
}
