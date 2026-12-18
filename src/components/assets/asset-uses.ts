import { parseMultipleValue, parseObjectValue, type CmsCollection, type CmsDataAdapter, type CmsField, type CmsRecord } from "../../cms/types";

/** One field of one record that points at an asset. */
export type AssetUse = {
  assetUrl: string;
  collectionId: string;
  collectionLabel: string;
  recordId: string;
  recordTitle: string;
  fieldPath: string;
  fieldLabel: string;
  snapshot: "working" | "published" | "staging";
};

/** Field types that can hold a file's address. Rich-text links can refer to files too. */
const FILE_FIELD_TYPES = new Set(["image", "image-gallery", "asset", "file", "video", "link", "richText"]);

function canUseAsset(field: CmsField): boolean {
  if (field.type === "object") return field.fields.some(canUseAsset);
  return FILE_FIELD_TYPES.has(field.type) || field.type === "textarea" || (field.type === "text" && /url$/i.test(field.key));
}

/** Collections whose records can point at an asset (the library itself excluded). */
export function assetUseSources(registry: readonly CmsCollection[]): CmsCollection[] {
  return registry.filter((collection) => collection.id !== "media-library" && collection.fields.some(canUseAsset));
}

type AssetFieldUse = Pick<AssetUse, "assetUrl" | "fieldPath" | "fieldLabel">;

function collectFieldUses(
  fields: readonly CmsField[],
  values: CmsRecord["values"],
  urls: readonly string[],
  uses: Map<string, AssetFieldUse>,
  parentPath = "",
  parentLabel = ""
): void {
  for (const field of fields.filter(canUseAsset)) {
    const fieldPath = parentPath ? `${parentPath}.${field.key}` : field.key;
    const fieldLabel = parentLabel ? `${parentLabel} › ${field.label}` : field.label;
    const value = values[field.key];
    if (field.type === "object") {
      try {
        const rows = field.cardinality === "multiple" ? parseMultipleValue(value) : [value];
        for (const row of rows) {
          try {
            const item = parseObjectValue(row);
            if (item) collectFieldUses(field.fields, item.values, urls, uses, fieldPath, fieldLabel);
          } catch {
            // Continue scanning readable siblings of an old malformed item.
          }
        }
        continue;
      } catch {
        // Retain any recognizable file address in a malformed legacy value.
      }
    }
    if (typeof value !== "string" || !value.includes("/")) continue;
    const text = value.replace(/\\+\//g, "/");
    for (const assetUrl of urls) {
      const url = assetUrl.replace(/[?#].*$/, "");
      if (!url) continue;
      let from = 0;
      while (from < text.length) {
        const index = text.indexOf(url, from);
        if (index === -1) break;
        from = index + url.length;
        if (from < text.length && !/[\s?#"'<>\\)\]},]/.test(text[from])) continue;
        uses.set(`${fieldPath}\0${assetUrl}`, { assetUrl, fieldPath, fieldLabel });
        break;
      }
    }
  }
}

/** Finds uses in both working and live values, once per record, field and file. */
export function findAssetUses(collection: CmsCollection, records: readonly CmsRecord[], urls: readonly string[]): AssetUse[] {
  const wanted = urls.filter(Boolean);
  if (wanted.length === 0) return [];
  return records.flatMap((record) => {
    const title = collection.titleField ? record.values[collection.titleField] : undefined;
    const fields = new Map<string, AssetFieldUse>();
    const candidates = collection.id === "form-submissions" ? collection.fields.filter(field => field.key === "attachment") : collection.fields;
    collectFieldUses(candidates, record.values, wanted, fields);
    const working = new Set(fields.keys());
    if (record.liveValues) collectFieldUses(candidates, record.liveValues, wanted, fields);
    return [...fields].map(([key, field]): AssetUse => ({
      snapshot: working.has(key) ? "working" : "published",
      ...field,
      collectionId: collection.id,
      collectionLabel: collection.label,
      recordId: record.id,
      recordTitle: (typeof title === "string" && title) || "Untitled"
    }));
  });
}

export type AssetUseLookup = { uses: AssetUse[]; complete: boolean; problem?: string };

export async function loadAssetUses(
  data: Pick<CmsDataAdapter, "listRecords">,
  registry: readonly CmsCollection[],
  urls: readonly string[]
): Promise<AssetUseLookup> {
  const groups = await Promise.allSettled(assetUseSources(registry).map(async (collection) => {
    const { records, total } = await data.listRecords(collection.id);
    if (records.length !== total) throw new Error("Incomplete asset lookup");
    return findAssetUses(collection, records, urls);
  }));
  return {
    uses: groups.flatMap((group) => group.status === "fulfilled" ? group.value : []),
    complete: groups.every((group) => group.status === "fulfilled")
  };
}

/** "Two pages and one article", for the delete confirmation. */
export function describeUses(uses: AssetUse[]): string {
  const byCollection = new Map<string, { label: string; records: Set<string> }>();
  for (const use of uses) {
    const entry = byCollection.get(use.collectionId) ?? { label: use.collectionLabel, records: new Set<string>() };
    entry.records.add(use.recordId);
    byCollection.set(use.collectionId, entry);
  }
  const parts = [...byCollection.values()].map(({ label, records }) => {
    const count = records.size;
    const noun = label.toLowerCase();
    const singular = noun.endsWith("ies") ? `${noun.slice(0, -3)}y` : noun.endsWith("s") ? noun.slice(0, -1) : noun;
    return `${count === 1 ? "one" : count === 2 ? "two" : count} ${count === 1 ? singular : noun}`;
  });
  const sentence = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0] ?? "";
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}
