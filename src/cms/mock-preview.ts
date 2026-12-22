import { validatePreview, type PreviewItem, type PreviewPage, type PreviewRequest } from "../components/site/preview-document";
import { getRecordTitle } from "../lib/records";
import { mockPreviewSnapshot } from "./mock-adapter";
import { collectionRegistry } from "./registry";

type RenderedPage = PreviewPage & { pageRecords: { path: string; collectionId: string; recordId: string }[] };

export async function requestMockPreview(request: PreviewRequest, features: readonly string[], signal: AbortSignal, navigation = false) {
  if (!import.meta.env.DEV) throw Object.assign(new Error("Local renderer required"), { code: "local_preview_unconfigured" });
  const collections = mockPreviewSnapshot(request.target, features);
  const response = await fetch("/__source-preview", {
    method: "POST", cache: "no-store", credentials: "omit", redirect: "error", signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...request, features, collections, navigation })
  });
  if (!response.ok) {
    const code = response.status === 404 ? "preview_page_missing" : response.status === 429 ? "preview_busy"
      : [403, 503].includes(response.status) ? "local_preview_unconfigured" : "preview_failed";
    throw Object.assign(new Error("Local preview failed"), { code });
  }
  const { pageRecords, ...page }: RenderedPage = await response.json();
  const pages = pageRecords.map(({ path, collectionId, recordId }): PreviewItem => {
    const collection = collectionRegistry.find(item => item.id === collectionId);
    const row = collections[collectionId]?.find(item => item.id === recordId);
    if (!collection || !row) throw new Error("Unknown preview record.");
    const item = { path, label: getRecordTitle(collection, row).trim() || "Untitled", publishStatus: row.publishStatus };
    return collectionId === "page-settings"
      ? { ...item, kind: "page" }
      : { ...item, kind: "cms", collectionId, collectionLabel: collection.label };
  });
  return validatePreview({ ...page, pages }, request);
}
