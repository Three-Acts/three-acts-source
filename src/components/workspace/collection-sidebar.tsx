import type { ReactNode } from "react";
import { NavItem } from "../atoms";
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
  onSelectCollection: (collectionId: string) => void;
  /** The panel's header: "Collections" in the CMS, "Ecommerce" for the shop. */
  title?: string;
};

/** A collection area's panel: the collections by group, with their counts. */
export function CollectionSidebar({ action, activeCollectionId, groups, isLoading, onSelectCollection, title = "Collections" }: CollectionSidebarProps) {
  return (
    <SitePanel.Root action={action} label={`${title}: collections`} title={title}>
      {isLoading ? <SitePanel.Message>Loading collections…</SitePanel.Message> : null}
      {groups.map((group) => (
        <SitePanel.Group key={group.group} title={group.group}>
          {group.collections.map((collection) => (
            <NavItem active={collection.id === activeCollectionId} count={collection.count} key={collection.id} onSelect={() => onSelectCollection(collection.id)}>
              {collection.label}
            </NavItem>
          ))}
        </SitePanel.Group>
      ))}
    </SitePanel.Root>
  );
}
