import type { ReactNode } from "react";
import { cn } from "../../lib/class-names";
import { Bar, focusRing, Logo, Tab } from "../atoms";
import { linkClick, type Navigate } from "./navigation";

export type DashboardTabLink = { id: string; label: string; href: string };

type DashboardTopBarProps = {
  activeTab: string;
  /** Right side: notifications and the account menu. */
  end: ReactNode;
  homeHref: string;
  navigate: Navigate;
  tabs: DashboardTabLink[];
};

/**
 * The top bar outside a site. On the agency dashboard its tabs are Dashboard,
 * Team and Settings; inside a client workspace, Overview, Members and
 * Settings. The logo returns to the dashboard.
 */
export function DashboardTopBar({ activeTab, end, homeHref, navigate, tabs }: DashboardTopBarProps) {
  return (
    <Bar
      className="border-cms-line-strong bg-cms-bg"
      end={end}
      leading={
        <a aria-label="All workspaces" className={cn("grid h-full w-9.25 place-items-center rounded-cms", focusRing)} href={homeHref} onClick={linkClick(homeHref, navigate)}>
          <Logo alt="" />
        </a>
      }
      render={<header />}
      start={
        <nav aria-label="Dashboard" className="flex h-full items-center gap-1">
          {tabs.map((tab) => (
            <Tab active={tab.id === activeTab} href={tab.href} key={tab.id} onClick={linkClick(tab.href, navigate)}>
              {tab.label}
            </Tab>
          ))}
        </nav>
      }
    />
  );
}
