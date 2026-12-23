import { Menu } from "@base-ui/react/menu";
import { ArrowLeftIcon, CheckIcon, PlusIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import type { ClientSite } from "../../cms/resolve-backend";
import { Avatar, focusRing, MenuItem, menuItemClass, MenuPopup, MenuSeparator } from "../atoms";
import { DashboardIcon } from "../dashboard/dashboard-icon";

export type SiteSwitcherProps = {
  site: ClientSite;
  sites: ClientSite[];
  workspaceName: string;
  disabled?: boolean;
  onChange: (slug: string) => void;
  /** Opens the workspace's New site dialog; left out when the person can't add sites. */
  onNewSite?: () => void;
  onAllWorkspaces?: () => void;
  /** Focus the trigger on mount, after a switch remounted the workspace. */
  autoFocus?: boolean;
};

/** "https://docs.example.com/" → "docs.example.com". */
function host(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).host;
  } catch {
    return undefined;
  }
}

/** The workspace / site breadcrumb at the left of the site top bar, opening the workspace's other sites. */
export function SiteSwitcher({ autoFocus, disabled, onAllWorkspaces, onChange, onNewSite, site, sites, workspaceName }: SiteSwitcherProps) {
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={`Site: ${site.name} in ${workspaceName}. Switch site`}
        autoFocus={autoFocus}
        className={cn("flex h-7 min-w-0 items-center gap-2 rounded-cms py-1 pl-1 pr-2 text-ui transition-colors hover:bg-cms-surface data-popup-open:bg-cms-surface disabled:pointer-events-none", focusRing)}
        disabled={disabled}
      >
        <Avatar className="size-5" name={workspaceName} shape="workspace" />
        <span className="truncate text-cms-muted">{workspaceName}</span>
        <span aria-hidden="true" className="text-cms-subtle">/</span>
        <span className="truncate font-medium text-cms-text">{site.name}</span>
        <DashboardIcon className="text-cms-muted" name="caret-up-down" />
      </Menu.Trigger>
      <MenuPopup align="start" className="flex w-75 flex-col overflow-hidden" sideOffset={6}>
        {/* Only the sites scroll, so the actions under them are always in view. */}
        <Menu.RadioGroup className="min-h-0 overflow-y-auto overscroll-contain" onValueChange={(slug: string) => { if (slug !== site.slug) onChange(slug); }} value={site.slug}>
          {sites.map((option) => {
            const address = host(option.siteUrl);
            return (
              <Menu.RadioItem className={cn(menuItemClass, "items-start py-2")} closeOnClick key={option.slug} value={option.slug}>
                <DashboardIcon className="mt-px text-cms-success" name="globe" />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="truncate text-cms-text">{option.name}</span>
                  <span className="truncate text-cms-subtle">{[workspaceName, address].filter(Boolean).join(" · ")}</span>
                </span>
                <Menu.RadioItemIndicator className="shrink-0 text-cms-accent">
                  <CheckIcon aria-hidden="true" size={13} />
                </Menu.RadioItemIndicator>
              </Menu.RadioItem>
            );
          })}
        </Menu.RadioGroup>
        {onNewSite || onAllWorkspaces ? <MenuSeparator className="shrink-0" /> : null}
        {onNewSite ? (
          <MenuItem className="shrink-0" icon={<PlusIcon aria-hidden="true" size={13} />} onClick={onNewSite}>
            New site
          </MenuItem>
        ) : null}
        {onAllWorkspaces ? (
          <MenuItem className="shrink-0" icon={<ArrowLeftIcon aria-hidden="true" size={13} />} onClick={onAllWorkspaces}>
            All workspaces
          </MenuItem>
        ) : null}
      </MenuPopup>
    </Menu.Root>
  );
}
