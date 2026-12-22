import { ApiRequestError } from "@three-acts/sdk";
import type { ApiFetch } from "@three-acts/sdk/auth";
import {
  assetUseSources as sources, findAssetUses as findUses, type AssetUse as FieldUse, type CmsCollection,
  type CmsDataAdapter, type CmsField, type CmsRecord
} from "../../cms/types";

export type AssetUse = FieldUse & { snapshot?: "working" | "published" | "staging" };
export type AssetUseLookup = { uses: AssetUse[]; complete: boolean; problem?: string };

// The pinned SDK scans embedded addresses in rich text. Use the same scanner
// for JSON-LD, text areas and plain URL fields, including nested blocks.
function searchableField(field: CmsField): CmsField {
  if (field.type === "object") return { ...field, fields: field.fields.map(searchableField) };
  if (field.type === "textarea" || (field.type === "text" && /url$/i.test(field.key))) {
    return { ...field, type: "textarea", format: "rich-text" };
  }
  return field;
}

function searchable(collection: CmsCollection): CmsCollection {
  const fields = collection.id === "form-submissions"
    ? collection.fields.filter(field => field.key === "attachment") : collection.fields;
  return { ...collection, fields: fields.map(searchableField) };
}

export function assetUseSources(registry: readonly CmsCollection[]) {
  return sources(registry.map(searchable));
}

export function findAssetUses(collection: CmsCollection, records: readonly CmsRecord[], urls: readonly string[]): AssetUse[] {
  return findUses(searchable(collection), records, urls).map(use => ({
    ...use, snapshot: use.working ? "working" : "published"
  }));
}

type SiteUse = Omit<AssetUse, "live" | "working"> & Partial<Pick<AssetUse, "live" | "working">>;

/** Ask the API to check current and earlier versions by library ID. It can
 * inspect staging and disabled features the editor cannot query directly. */
export async function loadSiteAssetUses(
  apiFetch: ApiFetch, registry: readonly CmsCollection[], ids: string[], signal: AbortSignal
): Promise<AssetUseLookup> {
  const uses: AssetUse[] = [];
  const collections = new Map(registry.map(collection => [collection.id, collection]));
  try {
    for (let index = 0; index < ids.length; index += 100) {
      const page = await apiFetch<{ uses: SiteUse[]; complete: boolean }>("/cms/media/uses", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: ids.slice(index, index + 100) }), signal
      });
      for (const use of page.uses) {
        const collection = collections.get(use.collectionId);
        uses.push({
          ...use, mode: collection ? collection.mode : "readonly",
          working: use.working ?? use.snapshot === "working",
          live: use.live ?? use.snapshot === "published"
        });
      }
      if (!page.complete) return { uses, complete: false };
    }
    return { uses, complete: true };
  } catch (error) {
    return { uses, complete: false, problem: error instanceof ApiRequestError && error.kind === "api" ? error.message : undefined };
  }
}

export async function loadAssetUses(
  data: Pick<CmsDataAdapter, "listRecords">,
  registry: readonly CmsCollection[],
  urls: readonly string[]
): Promise<AssetUseLookup> {
  const groups = await Promise.allSettled(assetUseSources(registry).map(async (collection) => {
    const { records, total } = await data.listRecords(collection.id);
    return { uses: findAssetUses(collection, records, urls), complete: records.length === total };
  }));
  return {
    uses: groups.flatMap((group) => group.status === "fulfilled" ? group.value.uses : []),
    complete: groups.every((group) => group.status === "fulfilled" && group.value.complete)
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
