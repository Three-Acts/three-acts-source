import { useEffect, useState } from "react";
import { ApiRequestError } from "@three-acts/sdk";
import { useCmsConnection } from "../../cms/backend-context";
import { useCollections, type CollectionsView } from "../../workspace";
import { loadAssetUses, type AssetUseLookup } from "./asset-uses";
import type { Asset } from "./asset-files";

const selectCollections = (view: CollectionsView) => view.items;

/** The service rechecks at write time. Pending or incomplete results never enable destructive actions. */
export function useAssetUses(assets: Asset[]): AssetUseLookup | null {
  const { apiFetch, backend } = useCmsConnection();
  const collections = useCollections(selectCollections);
  const key = JSON.stringify(assets.map(({ id, url }) => [id, url]));
  const [result, setResult] = useState<{ key: string; collections: typeof collections; lookup: AssetUseLookup } | null>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function check(): Promise<AssetUseLookup> {
      const entries: [string, string][] = JSON.parse(key);
      if (backend.name === "mock") {
        const urls = entries.map(([, url]) => url);
        const { mockStageUses } = await import("../../cms/mock-asset-uses");
        const { uses, complete } = await loadAssetUses(backend.data, collections, urls);
        return { uses: [...uses, ...mockStageUses(urls)], complete };
      }
      const uses: AssetUseLookup["uses"] = [];
      for (let index = 0; index < entries.length; index += 100) {
        const ids = entries.slice(index, index + 100).map(([id]) => id);
        const page = await apiFetch<AssetUseLookup>("/cms/media/uses", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids }), signal: controller.signal
        });
        uses.push(...page.uses);
        if (!page.complete) return { uses, complete: false };
      }
      return { uses, complete: true };
    }
    void check().catch((error: unknown): AssetUseLookup => ({
      uses: [], complete: false,
      problem: error instanceof ApiRequestError && error.kind === "api" ? error.message : undefined
    })).then(lookup => {
      if (active) setResult({ key, collections, lookup });
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [apiFetch, backend, collections, key]);

  return result?.key === key && result.collections === collections ? result.lookup : null;
}
