import type { ApiFetch } from "@three-acts/sdk/auth";
import type { CmsRecord } from "./types";

/** How a version was made. `automatic` is a publish Source started by itself. */
export type PublishEvent = "production" | "staging" | "scheduled" | "automatic" | "restored";

/** What the site held after one publish. */
export type PublishedVersion = {
  revision: string;
  publishedAt: string;
  actor: string | null;
  event: PublishEvent;
  /** When the version it was restored from was published. */
  restoredFrom: string | null;
  itemCount: number;
};
export type PublishedItem = { collection: string; id: string; values: CmsRecord["values"] };

export type SiteHistory = {
  /** Newest first. */
  versions: (offset: number, limit: number) => Promise<PublishedVersion[]>;
  /** Puts the live site's content back. Refused when it was published again after `expectedRevision`. */
  restore: (revision: string, expectedRevision: string | null) => Promise<Pick<PublishedVersion, "revision" | "publishedAt">>;
};

export function restSiteHistory(apiFetch: ApiFetch): SiteHistory {
  return {
    versions: async (offset, limit) =>
      (await apiFetch<{ versions: PublishedVersion[] }>(`/cms/history?offset=${offset}&limit=${limit}`, { cache: "no-store" })).versions,
    restore: (revision, expectedRevision) => apiFetch("/cms/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revision, confirm: true, expectedRevision })
    })
  };
}

/**
 * The newest version that went to the live site, which a restore replaces. A
 * run of staging publishes can push it past the versions already loaded.
 */
export async function liveRevision(history: Pick<SiteHistory, "versions">, loaded: readonly PublishedVersion[], limit: number): Promise<string | null> {
  let page = loaded;
  for (let offset = loaded.length; ; offset += limit) {
    const live = page.find(({ event }) => event !== "staging");
    if (live) return live.revision;
    page = await history.versions(offset, limit);
    if (!page.length) return null;
  }
}
