import type { PreviewItem } from "./preview-document";

function normalize(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

type Entry = { item: PreviewItem; search: string };
type Section = { key: string; label: string; entries: Entry[] };

/** The site owns its routes. Never infer a collection from a URL prefix. */
export function indexPreviewPages(items: PreviewItem[]) {
  const sections = new Map<string, Section>();
  for (const item of items) {
    const key = item.kind === "page" ? "pages" : `cms:${item.collectionId ?? ""}`;
    const label = item.kind === "page" ? "Pages" : item.collectionLabel ?? "CMS pages";
    let section = sections.get(key);
    if (!section) {
      section = { key, label, entries: [] };
      sections.set(key, section);
    }
    section.entries.push({ item, search: normalize(`${label} ${item.label} ${item.path}`) });
  }
  return [...sections.values()].sort((a, b) =>
    Number(b.key === "pages") - Number(a.key === "pages") || a.label.localeCompare(b.label));
}

// Fixed row heights let the picker render a small window of very large collections.
export const PAGE_ROW = 28;
export const PAGE_HEADING = 32;
export const PAGE_VIEWPORT = 392;

export function filterPreviewPages(sections: Section[], query: string) {
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  const paths: string[] = [];
  const offsets: number[] = [];
  let height = 0;
  const groups = sections.flatMap(section => {
    const entries = words.length ? section.entries.filter(entry => words.every(word => entry.search.includes(word))) : section.entries;
    if (!entries.length) return [];
    const start = paths.length;
    const top = height;
    height += PAGE_HEADING;
    for (const { item } of entries) {
      paths.push(item.path);
      offsets.push(height);
      height += PAGE_ROW;
    }
    return [{ key: section.key, label: section.label, entries, start, top, height: height - top }];
  });
  return { groups, paths, offsets, height };
}
