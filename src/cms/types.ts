// The CMS schema lives in the shared `@three-acts/authoring/cms` package so the
// API can validate writes against the same collection registry. This module
// re-exports it to keep existing import paths inside the CMS app working.
export * from "@three-acts/authoring/cms";

/** `selected` publishes the reviewed records alone. `preview` stages the queue with one more saved record, and publishes nothing. */
export type PublishScope = "selected" | "preview";

// The shared adapter exposes selected publishing. Source also supports staging
// a preview through the same call, which the REST adapter sends as preview=true.
import type { CmsBackend as SharedBackend, CmsDataAdapter as SharedData, PublishTarget, ReviewedRecord } from "@three-acts/authoring/cms";

export type CmsDataAdapter = Omit<SharedData, "publishQueued"> & {
  publishQueued: (collectionId?: string, reviewed?: ReviewedRecord[], target?: PublishTarget, version?: string, scope?: PublishScope) => ReturnType<SharedData["publishQueued"]>;
};

export type CmsBackend = Omit<SharedBackend, "data"> & { data: CmsDataAdapter };
