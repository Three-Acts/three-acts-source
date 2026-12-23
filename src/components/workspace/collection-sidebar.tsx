import type { ReactNode } from "react";
import { CONTEXT_MENU_HINT, ContextMenu, NavItem, type MenuItemOption } from "../atoms";
import type { CmsCollectionSummary } from "../../cms/types";
import * as SitePanel from "../site/site-panel";

export type CollectionGroup = {
  group: string;
  collections: CmsCollectionSummary[];
};

type CollectionSidebarProps = {
  /** A control in the panel's header, such as editing the collections themselves. */
  action?: ReactNode;
  activeCollectionId: string;
  groups: CollectionGroup[];
  isLoading: boolean;
  /** What right-clicking a collection offers, or undefined when it can't be changed. */
  menuFor?: (collection: CmsCollectionSummary) => MenuItemOption[] | undefined;
  onSelectCollection: (collectionId: string) => void;
  /** The panel's header: "Collections" in the CMS, "Ecommerce" for the shop. */
  title?: string;
};

/** A collection area's panel: the collections by group, with their counts. */
export function CollectionSidebar({ action, activeCollectionId, groups, isLoading, menuFor, onSelectCollection, title = "Collections" }: CollectionSidebarProps) {
  return (
    <SitePanel.Root action={action} label={`${title}: collections`} title={title}>
      {isLoading ? <SitePanel.Message>Loading collections…</SitePanel.Message> : null}
      {groups.map((group) => (
        <SitePanel.Group key={group.group} title={group.group}>
          {group.collections.map((collection) => {
            const menu = menuFor?.(collection);
            const row = (
              <NavItem active={collection.id === activeCollectionId} count={collection.count} description={menu ? CONTEXT_MENU_HINT : undefined} key={collection.id} onSelect={() => onSelectCollection(collection.id)}>
                {collection.label}
              </NavItem>
            );
            return menu ? <ContextMenu items={menu} key={collection.id}>{row}</ContextMenu> : row;
          })}
        </SitePanel.Group>
      ))}
    </SitePanel.Root>
  );
}
