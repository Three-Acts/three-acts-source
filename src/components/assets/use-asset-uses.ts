import { useEffect, useState } from "react";
import { useCmsConnection } from "../../cms/backend-context";
import { assetFileUrls } from "../../cms/types";
import { useCollections, type CollectionsView } from "../../workspace";
import { loadAssetUses, loadSiteAssetUses, type AssetUseLookup } from "./asset-uses";
import type { Asset } from "./asset-files";

const selectCollections = (view: CollectionsView) => view.items;

/** Keep the result scoped to the active site, files, versions and lookup attempt. */
export function useAssetUses(assets: Asset[]) {
  const { apiFetch, backend } = useCmsConnection();
  const collections = useCollections(selectCollections);
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify(assets.map(({ id, record }) => [id, assetFileUrls(record.values)]));
  const [result, setResult] = useState<{
    key: string;
    backend: typeof backend;
    collections: typeof collections;
    attempt: number;
    lookup: AssetUseLookup;
  } | null>(null);

  useEffect(() => {
    if (key === "[]") return;
    const controller = new AbortController();
    async function check(): Promise<AssetUseLookup> {
      const entries: [string, string[]][] = JSON.parse(key);
      if (backend.name !== "mock") {
        return loadSiteAssetUses(apiFetch, collections, entries.map(([id]) => id), controller.signal);
      }
      const urls = [...new Set(entries.flatMap(([, files]) => files))];
      const { mockStageUses } = await import("../../cms/mock-asset-uses");
      const { uses, complete } = await loadAssetUses(backend.data, collections, urls);
      return { uses: [...uses, ...mockStageUses(urls)], complete };
    }
    void check().catch(() => ({ uses: [], complete: false })).then(lookup => {
      if (!controller.signal.aborted) setResult({ key, backend, collections, attempt, lookup });
    });
    return () => controller.abort();
  }, [apiFetch, backend, collections, key, attempt]);

  const ready = result?.key === key && result.collections === collections && result.backend === backend && result.attempt === attempt;
  const lookup = key === "[]" ? { uses: [], complete: true } : ready ? result.lookup : null;
  return { lookup, retry: () => setAttempt(current => current + 1) };
}
