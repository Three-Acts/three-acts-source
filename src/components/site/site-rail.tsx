import { cn } from "../../lib/class-names";
import { focusRing, forcedCurrentClass, Tooltip } from "../atoms";
import { DashboardIcon, type DashboardIconName } from "../dashboard/dashboard-icon";

export type SiteRailItem<TArea extends string> = {
  id: TArea;
  label: string;
  icon: DashboardIconName;
  /** Marks something new in the area, e.g. unread submissions. */
  badge?: boolean;
};

type SiteRailProps<TArea extends string> = {
  active: TArea;
  items: SiteRailItem<TArea>[];
  onSelect: (area: TArea) => void;
};

/** The left rail of a site: one icon per area, labelled by a tooltip. */
export function SiteRail<TArea extends string>({ active, items, onSelect }: SiteRailProps<TArea>) {
  return (
    <nav aria-label="Site" className="flex w-9.25 shrink-0 flex-col items-center gap-0.5 border-r border-cms-line-strong bg-cms-bg p-1">
      {items.map((item) => {
        const current = item.id === active;
        return (
          <Tooltip content={item.label} key={item.id} side="right">
            <button
              aria-current={current ? "page" : undefined}
              aria-label={item.badge ? `${item.label}, new items` : item.label}
              className={cn(
                "relative grid size-7 shrink-0 place-items-center rounded-cms transition-colors",
                current ? cn("bg-cms-raised text-cms-text", forcedCurrentClass) : "text-cms-muted hover:bg-cms-surface hover:text-cms-text",
                focusRing
              )}
              onClick={() => onSelect(item.id)}
              type="button"
            >
              <DashboardIcon name={item.icon} />
              {item.badge ? <span aria-hidden="true" className="absolute left-4.25 top-1.5 size-1.25 rounded-full bg-cms-accent" /> : null}
            </button>
          </Tooltip>
        );
      })}
    </nav>
  );
}
