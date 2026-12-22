// The CMS schema lives in the shared `@three-acts/authoring/cms` package so the
// API can validate writes against the same collection registry. This module
// re-exports it to keep existing import paths inside the CMS app working.
export * from "@three-acts/authoring/cms";

// The pinned authoring package predates independent deployment destinations.
// Keep target-aware calls compatible with the package's existing adapters.
import {
  CmsError,
  parseLinkValue,
  validateFieldValue as sharedFieldValue,
  validateLinkValue as sharedLinkValue
} from "@three-acts/authoring/cms";
import type {
  CmsBackend as SharedBackend,
  CmsDataAdapter as SharedData,
  CmsField,
  CmsRecordValue,
  LinkField as SharedLinkField,
  CmsPublishingAdapter as SharedPublishing,
  SiteDomain,
  SiteDomainAction,
  PublishBody as SharedPublishBody,
  ReviewedRecord,
  SiteDeployStatusQuery as SharedStatusQuery,
  SiteDeployStatus,
  SiteDeployTrigger as SharedTrigger,
  SitePerson as SharedPerson,
  SitePublishing as SharedSitePublishing
} from "@three-acts/authoring/cms";

export type PublishTarget = "staging" | "production";
export type PublishBody = SharedPublishBody & { version?: string; target?: PublishTarget; scope?: "selected"; preview?: true };
/** `selected` publishes the reviewed records alone. `preview` stages the queue with one more saved record, and publishes nothing. */
export type PublishScope = "selected" | "preview";
export type SiteDeployStatusQuery = SharedStatusQuery & { target?: PublishTarget };
export type PublishingEnvironment = {
  /** Vercel project domains, including its managed vercel.app address. */
  domains: SiteDomain[];
  repository: string | null;
  branch: string | null;
  /** Opaque guard against changing the reviewed project, branch or address. */
  version: string;
  issue?: string;
  /** Source pins the branch and staging address on automatically provisioned sites. */
  managed?: boolean;
};

export type SiteDeployTrigger = SharedTrigger & { deploymentId?: string };
export type SitePublishing = SharedSitePublishing & {
  homepageSource?: "launch";
  scheduling?: boolean;
  environments?: Partial<Record<PublishTarget, PublishingEnvironment>>;
  destinations?: Record<PublishTarget, string | null>;
};
export type CmsDataAdapter = Omit<SharedData, "publishQueued"> & {
  publishQueued: (collectionId?: string, reviewed?: ReviewedRecord[], target?: PublishTarget, version?: string, scope?: PublishScope) => ReturnType<SharedData["publishQueued"]>;
};
export type CmsPublishingAdapter = Pick<SharedPublishing, "localRelease" | "reconcileAddress"> & {
  prepareDeploy?: (target: PublishTarget, revision?: string, version?: string) => Promise<Pick<SiteDeployTrigger, "triggeredAt" | "revision">>;
  get: () => Promise<SitePublishing>;
  addDomain: (name: string, target?: PublishTarget) => Promise<SitePublishing>;
  domainAction: (name: string, action: SiteDomainAction, target?: PublishTarget) => Promise<SitePublishing>;
  removeDomain: (name: string, target?: PublishTarget) => Promise<SitePublishing>;
  branches: (target: PublishTarget) => Promise<string[]>;
  setBranch: (target: PublishTarget, branch: string, version: string) => Promise<SitePublishing>;
  deploy: (revision?: string, target?: PublishTarget, version?: string) => Promise<SiteDeployTrigger>;
  deployStatus: (query: SiteDeployStatusQuery) => Promise<SiteDeployStatus>;
};
export type CmsBackend = Omit<SharedBackend, "data" | "publishing"> & {
  data: CmsDataAdapter;
  publishing?: CmsPublishingAdapter;
};

/** The account detail endpoint adds access changes when supported by the site. */
export type SitePerson = SharedPerson & {
  accessHistory?: Array<{ changedAt: string; disabled: boolean }>;
};

/** A custom link field opens a page, file, email or phone number. A bare `#section` has no page to belong to. */
export type LinkField = SharedLinkField & { fragments?: false };

export function validateLinkValue(raw: unknown, options: Omit<NonNullable<Parameters<typeof sharedLinkValue>[1]>, "field"> & { field?: LinkField } = {}): string | null {
  const problem = sharedLinkValue(raw, options);
  if (problem || options.field?.fragments !== false) return problem;
  return parseLinkValue(raw)?.href.startsWith("#") ? "Enter a web address, a site path such as /contact, an email address or a phone number." : null;
}

export function validateFieldValue(field: CmsField, value: CmsRecordValue, enforceRequired = false): CmsRecordValue {
  const next = sharedFieldValue(field, value, enforceRequired);
  const problem = field.type === "link" ? validateLinkValue(next, { field }) : null;
  if (problem) throw new CmsError("validation", problem, { details: { field: field.key } });
  return next;
}
