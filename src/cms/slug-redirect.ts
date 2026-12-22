import type { ApiFetch } from "@three-acts/sdk/auth";
import { CmsError, cmsApiPaths, type CmsRecord } from "./types";

export type SlugChange = {
  collectionId: string;
  recordId: string;
  liveSlug: string;
  slug: string;
  replaceModifiedAt?: string;
};

export function slugPaths(prefix: string, { liveSlug, slug, collectionId, recordId }: SlugChange) {
  const path = prefix.replace(/^(?:https?:\/\/)?[^/]+/i, "");
  const valid = (part: string) => /^[\w~-][\w.~-]{0,254}$/.test(part);
  if (!path.startsWith("/") || !path.endsWith("/") || !valid(liveSlug) || !valid(slug) || liveSlug === slug) return null;
  return {
    sourcePath: path.slice(1) + liveSlug,
    targetUrl: path + slug,
    ruleId: `slug:${collectionId}:${encodeURIComponent(recordId)}:${liveSlug}`
  };
}

export function isManagedPath(collectionId: string | undefined, ruleId: unknown, key: string) {
  return collectionId === "redirect-rules" && (key === "sourcePath" || key === "targetUrl") && String(ruleId).startsWith("slug:");
}

export function assertManagedPathsKept(collectionId: string, stored: CmsRecord, values: CmsRecord["values"]) {
  for (const key of ["sourcePath", "targetUrl"]) {
    if (isManagedPath(collectionId, stored.values.ruleId, key) && values[key] !== stored.values[key]) {
      throw new CmsError("validation", "The item’s slug controls these paths. Delete this rule and add a manual redirect to change them.");
    }
  }
}

export function matchingRedirects(records: CmsRecord[], sourcePath: string) {
  return records.filter(rule => String(rule.values.sourcePath).trim().replace(/^\/+|\/+$/g, "") === sourcePath);
}

export function requestSlugRedirect(apiFetch: ApiFetch, { collectionId, recordId, ...request }: SlugChange) {
  return apiFetch<CmsRecord>(`${cmsApiPaths.record(collectionId, recordId)}/redirect`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request)
  });
}
