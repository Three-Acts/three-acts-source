import type { LinkField, LinkType, LinkValue } from "../cms/types";

/**
 * The link types a field offers, in menu order. Page and Collection item only
 * appear when the site configured destinations for them, so an editor never
 * picks a type with nothing to choose. Page section is no longer offered: the
 * CMS can't read a section's id from the deployed site, so it only appears
 * for a value that already uses it, until the editor changes the type.
 */
export function linkTypeChoices(field: LinkField, current?: LinkType): LinkType[] {
  const choices: LinkType[] = ["url"];
  if (field.pages?.length || current === "page") choices.push("page");
  if (field.collections?.some((collection) => collection.items.length) || current === "collection") choices.push("collection");
  if (current === "section") choices.push("section");
  choices.push("email", "phone", "file");
  return choices;
}

export type CollectionItemChoice = {
  /** Positional key for the picker: item ids are only unique within their collection. */
  key: string;
  collectionId: string;
  recordId: string;
  label: string;
  href: string;
  /** The collection's label, shown as the item's group heading. */
  group: string;
};

/** Every configured collection item as one flat, grouped list for a single picker. */
export function collectionItemChoices(field: LinkField): CollectionItemChoice[] {
  return (field.collections ?? []).flatMap((collection, collectionIndex) =>
    collection.items.map((item, itemIndex) => ({
      key: `${collectionIndex}:${itemIndex}`,
      collectionId: collection.id,
      recordId: item.id,
      label: item.label,
      href: item.href,
      group: collection.label
    }))
  );
}

/** The picker key for the item a link points at, or "" when it points at none we know. */
export function selectedCollectionItemKey(choices: CollectionItemChoice[], link: Pick<LinkValue, "collectionId" | "recordId">): string {
  return choices.find((choice) => choice.collectionId === link.collectionId && choice.recordId === link.recordId)?.key ?? "";
}
