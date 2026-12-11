import type { CmsCollection, CmsDataAdapter, CmsRecord } from "../cms/types";
import { parseFileValue, parseImageValue } from "../cms/types";
import { matchesAccept } from "../components/atoms/file-utils";

/** A file already in the site's Media Library, offered by the link control's file picker. */
export type MediaFileOption = {
  id: string;
  /** The asset's name in the Media Library (its title field), else the file name. */
  label: string;
  href: string;
  fileName: string;
  size?: number;
  contentType?: string;
};

const CONTENT_TYPES: Record<string, string> = {
  avif: "image/avif",
  csv: "text/csv",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  gif: "image/gif",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  m4v: "video/x-m4v",
  mov: "video/quicktime",
  mp4: "video/mp4",
  pdf: "application/pdf",
  png: "image/png",
  svg: "image/svg+xml",
  txt: "text/plain",
  webm: "video/webm",
  webp: "image/webp",
  zip: "application/zip"
};

/** The last path segment of a URL, decoded; "" when there is none. */
export function fileNameFromUrl(href: string): string {
  const path = href.split(/[?#]/)[0] ?? "";
  const segment = path.split("/").filter(Boolean).at(-1) ?? "";
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** A best guess at the content type from the file extension, for accept filtering. */
export function contentTypeForFileName(fileName: string): string | undefined {
  const extension = fileName.toLowerCase().split(".").at(-1);
  return extension ? CONTENT_TYPES[extension] : undefined;
}

/** The file stored in one record's upload field, in whichever shape that field keeps it. */
function storedFile(field: CmsCollection["fields"][number], raw: unknown): { src: string; fileName?: string; size?: number; contentType?: string } | null {
  if (field.type === "image") return parseImageValue(raw);
  if (field.type === "file" || field.type === "video") return parseFileValue(raw);
  if (field.type === "asset") return typeof raw === "string" && raw.trim() ? { src: raw.trim() } : null;
  return null;
}

/**
 * Every uploaded file the Media Library collections hold, one option per
 * distinct URL, sorted by name. Records with no file are skipped.
 */
export function mediaFileOptions(collections: readonly CmsCollection[], recordsByCollection: ReadonlyMap<string, readonly CmsRecord[]>): MediaFileOption[] {
  const options = new Map<string, MediaFileOption>();
  for (const collection of collections) {
    if (collection.settingsView !== "media") continue;
    const uploadFields = collection.fields.filter((field) => field.type === "asset" || field.type === "file" || field.type === "image" || field.type === "video");
    for (const record of recordsByCollection.get(collection.id) ?? []) {
      for (const field of uploadFields) {
        const file = storedFile(field, record.values[field.key]);
        if (!file?.src || options.has(file.src)) continue;
        const fileName = file.fileName || fileNameFromUrl(file.src) || file.src;
        const title = collection.titleField ? String(record.values[collection.titleField] ?? "").trim() : "";
        options.set(file.src, {
          id: record.id,
          label: title || fileName,
          href: file.src,
          fileName,
          size: file.size,
          contentType: file.contentType ?? contentTypeForFileName(fileName)
        });
        break;
      }
    }
  }
  return [...options.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/** Whether a Media Library file suits a field's `accept` list (no list accepts everything). */
export function acceptsMediaFile(option: MediaFileOption, accept?: string): boolean {
  return matchesAccept({ name: option.fileName, type: option.contentType ?? "" }, accept);
}

/** Loads the Media Library's files through the data adapter. */
export async function listMediaFiles(data: CmsDataAdapter): Promise<MediaFileOption[]> {
  const collections = (await data.listCollections()).filter((collection) => collection.settingsView === "media");
  const entries = await Promise.all(collections.map(async (collection) => [collection.id, (await data.listRecords(collection.id)).records] as const));
  return mediaFileOptions(collections, new Map(entries));
}
