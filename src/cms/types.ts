// The CMS schema lives in the shared `@three-acts/authoring/cms` package so the
// API can validate writes against the same collection registry. This module
// re-exports it to keep existing import paths inside the CMS app working.
export * from "@three-acts/authoring/cms";

// The pinned authoring package predates independent deployment destinations.
// Keep target-aware calls compatible with the package's existing adapters.
import type {
  CmsBackend as SharedBackend,
  CmsDataAdapter as SharedData,
  CmsPublishingAdapter as SharedPublishing,
  PublishBody as SharedPublishBody,
  ReviewedRecord,
  SiteDeployStatusQuery as SharedStatusQuery,
  SiteDeployStatus,
  SiteDeployTrigger,
  SitePublishing as SharedSitePublishing
} from "@three-acts/authoring/cms";

export type PublishTarget = "staging" | "production";
export type PublishBody = SharedPublishBody & { target?: PublishTarget };
export type SiteDeployStatusQuery = SharedStatusQuery & { target?: PublishTarget };
export type SitePublishing = SharedSitePublishing & {
  homepageSource?: "launch";
  destinations?: Record<PublishTarget, string | null>;
};
export type CmsDataAdapter = Omit<SharedData, "publishQueued"> & {
  publishQueued: (collectionId?: string, reviewed?: ReviewedRecord[], target?: PublishTarget) => ReturnType<SharedData["publishQueued"]>;
};
export type CmsPublishingAdapter = Omit<SharedPublishing, "get" | "deploy" | "deployStatus"> & {
  get: () => Promise<SitePublishing>;
  deploy: (revision?: string, target?: PublishTarget) => Promise<SiteDeployTrigger>;
  deployStatus: (query: SiteDeployStatusQuery) => Promise<SiteDeployStatus>;
};
export type CmsBackend = Omit<SharedBackend, "data" | "publishing"> & {
  data: CmsDataAdapter;
  publishing?: CmsPublishingAdapter;
};
