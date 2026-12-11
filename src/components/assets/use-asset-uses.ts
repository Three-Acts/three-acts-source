import { useEffect, useState } from "react";
import { useCmsBackend } from "../../cms/backend-context";
import { useCollections, type CollectionsView } from "../../workspace";
import { loadAssetUses, type AssetUseLookup } from "./asset-uses";

const selectCollections = (view: CollectionsView) => view.items;

/**
 * Looks for asset uses in the collections already loaded for the selected site.
 * Null means the lookup is pending. Incomplete lookups still show confirmed uses.
 */
export function useAssetUses(urls: string[]): AssetUseLookup | null {
  const { data } = useCmsBackend();
  const collections = useCollections(selectCollections);
  const key = [...new Set(urls.filter(Boolean))].sort().join("\n");
  const [result, setResult] = useState<{ key: string; collections: typeof collections; lookup: AssetUseLookup } | null>(null);

  useEffect(() => {
    if (!key) return;
    let active = true;
    void loadAssetUses(data, collections, key.split("\n")).then((lookup) => {
      if (active) setResult({ key, collections, lookup });
    });
    return () => {
      active = false;
    };
  }, [collections, data, key]);

  if (!key) return { uses: [], complete: true };
  return result?.key === key && result.collections === collections ? result.lookup : null;
}
