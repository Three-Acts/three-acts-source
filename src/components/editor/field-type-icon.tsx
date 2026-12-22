import {
  ArticleIcon,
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

/** Figma FieldType. Closed shapes are duotone; open ones (letters, lines, links) have nothing to fill, so they stay regular. */
const TYPES: Record<FieldTypeName, readonly [Icon, "regular" | "duotone"]> = {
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
  code: [BracketsCurlyIcon, "regular"]
};

/** The field's type as a 14px icon, in the colour of the label beside it. */
export function FieldTypeIcon({ field }: { field: CmsField }) {
  const [TypeIcon, weight] = TYPES[fieldTypeName(field)];
  return <TypeIcon aria-hidden="true" className="shrink-0" size={14} weight={weight} />;
}
