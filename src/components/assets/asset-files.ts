import { MAX_DIRECT_ASSET_UPLOAD_BYTES, type CmsRecord, type CmsRecordValue } from "../../cms/types";

/** The panel's kinds. Everything that isn't an image or a video is a document. */
export type AssetKind = "image" | "video" | "document";

/** The `accept` for the upload picker: images, video, PDF and CSV. */
export const ACCEPTED_ASSET_TYPES = "image/*,video/*,application/pdf,text/csv,.pdf,.csv";

/** The kinds the refusal toast names. */
export const ACCEPTED_ASSET_SUMMARY = "images, video, PDF or CSV files";

const EXTENSION_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  svg: "image/svg+xml",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  pdf: "application/pdf",
  csv: "text/csv"
};

const TYPE_LABELS: Record<string, string> = {
  "image/jpeg": "JPEG",
  "image/png": "PNG",
  "image/gif": "GIF",
  "image/webp": "WebP",
  "image/avif": "AVIF",
  "image/svg+xml": "SVG",
  "video/mp4": "MP4",
  "video/webm": "WebM",
  "video/quicktime": "MOV",
  "application/pdf": "PDF",
  "text/csv": "CSV"
};

export function extensionOf(name: string): string {
  const match = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(name);
  return match ? match[1].toLowerCase() : "";
}

/** The file's media type: what the upload reported, else a guess from its name. */
export function mediaTypeOf(fileType: string, name: string): string {
  return fileType || EXTENSION_TYPES[extensionOf(name)] || "";
}

export function assetKindOf(mediaType: string): AssetKind {
  if (mediaType.startsWith("image/")) return "image";
  if (mediaType.startsWith("video/")) return "video";
  return "document";
}

/** Whether Assets takes this file: images, video, PDF and CSV, by type or, when the browser gives none, by extension. */
export function isAcceptedAssetFile(file: Pick<File, "name" | "type">): boolean {
  const type = mediaTypeOf(file.type, file.name);
  return type.startsWith("image/") || type.startsWith("video/") || type === "application/pdf" || type === "text/csv";
}

/** Why a file can't be uploaded however often it's tried, or `undefined`. Said before anything is sent. */
export function assetFileProblem(file: Pick<File, "name" | "size">): string | undefined {
  if (file.size === 0) return `${file.name} is empty. Choose another file.`;
  if (file.size > MAX_DIRECT_ASSET_UPLOAD_BYTES) return `${file.name} is larger than ${MAX_DIRECT_ASSET_UPLOAD_BYTES / (1024 * 1024)} MiB. Choose a smaller file.`;
  return undefined;
}

/** 182 kB, 18.4 MB, 2 kB: decimal units, one decimal place from a megabyte up. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1_000) return `${Math.round(bytes)} B`;
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1_000))} kB`;
  if (bytes < 1_000_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
}

export type Asset = {
  id: string;
  name: string;
  alt: string;
  license: string;
  sensitive: boolean;
  /** Where the file is served from. */
  url: string;
  mediaType: string;
  kind: AssetKind;
  size: number;
  width: number;
  height: number;
  uploadedAt: string;
  record: CmsRecord;
};

const text = (value: CmsRecordValue | undefined) => (typeof value === "string" ? value : "");
const number = (value: CmsRecordValue | undefined) => (typeof value === "number" ? value : Number(value) || 0);

/** A media-library record as the Assets screen reads it. */
export function toAsset(record: CmsRecord): Asset {
  const { values } = record;
  const url = text(values.file);
  const name = text(values.assetName) || url.split("/").pop() || "Untitled asset";
  const mediaType = mediaTypeOf(text(values.fileType), url || name);
  return {
    id: record.id,
    name,
    alt: text(values.altText),
    license: text(values.license),
    sensitive: values.sensitive === true,
    url,
    mediaType,
    kind: assetKindOf(mediaType),
    size: number(values.fileSize),
    width: number(values.width),
    height: number(values.height),
    uploadedAt: text(values.uploadedAt) || record.createdAt,
    record
  };
}

/** "Image · JPEG", "Video · MP4", "Document · PDF". */
export function typeLabel(asset: Pick<Asset, "kind" | "mediaType" | "name">): string {
  const kind = asset.kind === "image" ? "Image" : asset.kind === "video" ? "Video" : "Document";
  const format = TYPE_LABELS[asset.mediaType] ?? extensionOf(asset.name).toUpperCase();
  return format ? `${kind} · ${format}` : kind;
}

/** The card's second line: an image's size in pixels then bytes; otherwise its format then bytes. */
export function assetMeta(asset: Pick<Asset, "kind" | "mediaType" | "name" | "size" | "width" | "height">): string {
  const lead = asset.kind === "image" && asset.width > 0 && asset.height > 0
    ? `${asset.width} × ${asset.height}`
    : TYPE_LABELS[asset.mediaType] ?? extensionOf(asset.name).toUpperCase();
  return [lead, formatBytes(asset.size)].filter(Boolean).join(" · ");
}

/** The details pane's line under the name: the file's extension, then its pixel size and bytes ("JPG · 1600 × 1067 · 182 kB"). */
export function detailsMeta(asset: Pick<Asset, "kind" | "mediaType" | "name" | "size" | "width" | "height">): string {
  const format = extensionOf(asset.name).toUpperCase() || TYPE_LABELS[asset.mediaType] || "";
  const pixels = asset.kind === "image" && asset.width > 0 && asset.height > 0 ? `${asset.width} × ${asset.height}` : "";
  return [format, pixels, formatBytes(asset.size)].filter(Boolean).join(" · ");
}

export type AssetSort = "uploaded-desc" | "uploaded-asc" | "name-asc" | "size-desc";
export type AssetFilter = "all" | "missing-alt" | "sensitive";

/** The Assets view: kind (panel), search (name or alt text), filter, then sort. */
export function viewAssets(assets: Asset[], { filter, kind, query, sort }: { filter: AssetFilter; kind: AssetKind | "all"; query: string; sort: AssetSort }): Asset[] {
  const needle = query.trim().toLowerCase();
  const shown = assets.filter((asset) =>
    (kind === "all" || asset.kind === kind)
    && (filter === "all" || (filter === "missing-alt" ? asset.kind === "image" && !asset.alt.trim() : asset.sensitive))
    && (!needle || asset.name.toLowerCase().includes(needle) || asset.alt.toLowerCase().includes(needle))
  );
  const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  return shown.sort((a, b) => {
    if (sort === "name-asc") return byName.compare(a.name, b.name);
    if (sort === "size-desc") return b.size - a.size;
    const order = a.uploadedAt.localeCompare(b.uploadedAt);
    return sort === "uploaded-asc" ? order : -order;
  });
}
