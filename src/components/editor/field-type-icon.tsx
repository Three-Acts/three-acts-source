import {
  ArticleIcon,
  AtIcon,
  BracketsCurlyIcon,
  CalendarDotsIcon,
  FileTextIcon,
  FilmStripIcon,
  GlobeSimpleIcon,
  HashIcon,
  ImageIcon,
  ImagesIcon,
  LinkSimpleIcon,
  ListChecksIcon,
  PaperclipIcon,
  RowsIcon,
  TagIcon,
  TextAlignLeftIcon,
  TextTIcon,
  ToggleLeftIcon,
  TreeStructureIcon,
  type Icon
} from "@phosphor-icons/react";
import type { CmsField } from "../../cms/types";
import { fieldTypeName, type FieldTypeName } from "./field-type";

/** A CMS field's type, or a form's email question. */
export type FieldTypeIconName = FieldTypeName | "email";

/** Figma FieldType. Closed shapes are duotone; open ones (letters, lines, links) have nothing to fill, so they stay regular. */
const TYPES: Record<FieldTypeIconName, readonly [Icon, "regular" | "duotone"]> = {
  text: [TextTIcon, "regular"],
  longText: [TextAlignLeftIcon, "regular"],
  richText: [ArticleIcon, "duotone"],
  slug: [GlobeSimpleIcon, "duotone"],
  tags: [TagIcon, "duotone"],
  number: [HashIcon, "duotone"],
  date: [CalendarDotsIcon, "duotone"],
  toggle: [ToggleLeftIcon, "duotone"],
  select: [ListChecksIcon, "regular"],
  reference: [TreeStructureIcon, "duotone"],
  link: [LinkSimpleIcon, "regular"],
  image: [ImageIcon, "duotone"],
  gallery: [ImagesIcon, "duotone"],
  video: [FilmStripIcon, "duotone"],
  file: [FileTextIcon, "duotone"],
  asset: [PaperclipIcon, "regular"],
  list: [RowsIcon, "duotone"],
  code: [BracketsCurlyIcon, "regular"],
  email: [AtIcon, "regular"]
};

/** A field type as a 14px icon, in the colour of the text beside it. */
export function TypeIcon({ name }: { name: FieldTypeIconName }) {
  const [Icon, weight] = TYPES[name];
  return <Icon aria-hidden="true" className="shrink-0" size={14} weight={weight} />;
}

export function FieldTypeIcon({ field }: { field: CmsField }) {
  return <TypeIcon name={fieldTypeName(field)} />;
}
