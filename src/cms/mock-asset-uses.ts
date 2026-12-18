import { assetUseSources, findAssetUses, type AssetUse } from "../components/assets/asset-uses";
import { collectionRegistry } from "./registry";
import { CmsError, type CmsRecord } from "./types";

let staged: Record<string, CmsRecord[]> = {};

export function captureMockStage(snapshot: Record<string, CmsRecord[]>, rules: CmsRecord[] = []) {
  // Manual redirects can point directly at a file. Only their public paths
  // ship to staging. Linked slug rules resolve exclusively to page routes.
  const redirects = rules.filter(rule => !String(rule.values.ruleId).startsWith("slug:")).map(rule => ({
    ...rule, liveValues: null, values: { sourcePath: rule.values.sourcePath, targetUrl: rule.values.targetUrl }
  }));
  staged = structuredClone({ ...snapshot, "redirect-rules": redirects });
}

export function mockStageUses(urls: string[]): AssetUse[] {
  return assetUseSources(collectionRegistry).flatMap(collection =>
    findAssetUses(collection, staged[collection.id] ?? [], urls).map(use => ({ ...use, snapshot: "staging" as const }))
  );
}

export function mockFileInUse(records: Record<string, CmsRecord[]>, url: string) {
  return assetUseSources(collectionRegistry).some(collection =>
    findAssetUses(collection, records[collection.id] ?? [], [url]).length > 0
  ) || mockStageUses([url]).length > 0;
}

export function requireUnusedMockAsset(records: Record<string, CmsRecord[]>, asset: CmsRecord) {
  const url = asset.values.file;
  if (typeof url === "string" && url && mockFileInUse(records, url)) {
    throw new CmsError("validation", "This file is still in use. Change the references and publish any affected versions first.");
  }
}
