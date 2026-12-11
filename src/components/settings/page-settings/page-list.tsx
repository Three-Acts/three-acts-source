import { NavItem } from "../../atoms";
import type { CmsRecord } from "../../../cms/types";
import * as SitePanel from "../../site/site-panel";
import { text } from "./seo";

type PageListProps = {
  isLoading: boolean;
  onSelect: (pageId: string) => void;
  pages: CmsRecord[];
  selectedId: string | null;
};

/** The Pages panel: the site's static pages by name. Their publish state shows on the open page. */
export function PageList({ isLoading, onSelect, pages, selectedId }: PageListProps) {
  return (
    <SitePanel.Root title="Pages">
      {isLoading ? <SitePanel.Message>Loading pages…</SitePanel.Message> : null}
      {!isLoading && pages.length === 0 ? <SitePanel.Message>No pages yet. Add one for each static route the site renders.</SitePanel.Message> : null}
      <SitePanel.List>
        {pages.map((page) => (
          <NavItem active={page.id === selectedId} key={page.id} onSelect={() => onSelect(page.id)}>
            {text(page.values, "pageName") || "Untitled page"}
          </NavItem>
        ))}
      </SitePanel.List>
    </SitePanel.Root>
  );
}
