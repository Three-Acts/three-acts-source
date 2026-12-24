import { assetAddress, assetFileUrls, trackAssetReplacement } from "./types";
import { markSampleTestPayment } from "./mock-test-payment";
import { mockRegistry } from "./mock-site-store";
import { validateArticleRoutes, validateRouteChanges } from "./types";
import { assertTypedDeleteAllowed, withTypedReferenceLock } from "@three-acts/authoring/cms";
import { cloneSeedCollections, seedBrand } from "@three-acts/authoring/cms/seed";
import { discountCodeKey, validateStockAvailability } from "./types";
import { isCustomFormId } from "@three-acts/sdk/forms";
import { CmsError, MAX_ASSET_UPLOAD_BYTES, applyComputedFields, assertReferencesKept, canCreateRecords, createValidationCollector, defaultValueForField, hasPublishWorkflow, importUpdateStatus, isUniqueField, matchImportRows, resolveSavedStatus, isReadOnlyField, validateFieldValue, validateUniqueFieldValues, preserveReadOnlyChildren, resolveFieldPath, serializeImageGallery, serializeImageValue, validateReferences, withoutExistingUniqueValues } from "./types";
import type {
  AssetUploadResult,
  CmsBackend,
  CmsCollection,
  CmsField,
  CmsRecord,
  CmsRecordValue,
  ImportRecordsOptions,
  ListRecordsOptions,
  PublishStatus,
  PublishScope,
  PublishTarget,
  ReviewedRecord,
  SaveRecordOptions,
  SelectField
} from "./types";
import { normalizeDateTime } from "../lib/format";
import { fieldValues } from "../lib/field-drafts";
import type { SeenForm, SiteUsage } from "./site-forms";
import { parseSubmissionSnapshot } from "../lib/form-submission";
import { restoreDigest } from "../lib/restore-operation";
import { createMockPeople } from "./mock-people";
import { createMockHistory } from "./mock-history";
import { createMockSiteHistory } from "./mock-site-history";
import { createMockPublishing, mockDeployConfigured } from "./mock-publishing";
import { assertNotScheduled, isScheduledPublish } from "./mock-schedules";
import { captureMockStage, mockFileInUse, requireUnusedMockAsset } from "./mock-asset-uses";
import { withMockFailures } from "./mock-faults";
import type { PublishedItem, PublishEvent, SiteHistory } from "./site-history";
import { mockAuthClient } from "../auth/mock-auth-client";
import { assertManagedPathsKept, matchingRedirects, slugPaths, type SlugChange } from "./slug-redirect";

function matchesAccept(file: File, accept?: string): boolean {
  const patterns = (accept ?? "")
    .split(",")
    .map((pattern) => pattern.trim().toLowerCase())
    .filter(Boolean);
  if (patterns.length === 0) return true;
  const fileName = file.name.toLowerCase();
  const contentType = file.type.toLowerCase();
  return patterns.some((pattern) => {
    if (pattern.startsWith(".")) return fileName.endsWith(pattern);
    if (pattern.endsWith("/*")) return contentType.startsWith(pattern.slice(0, -1));
    return contentType === pattern;
  });
}

/**
 * The mock backend serves a fresh deep clone of the shared "Fynbos & Fire"
 * seed (`@three-acts/authoring/cms/seed`), so the CMS, the API memory store and
 * the web mock source all show the same realistic data. Edits live in memory
 * for the lifetime of the page.
 */
const records: Record<string, CmsRecord[]> = cloneSeedCollections();
markSampleTestPayment(records);

// Linked rules only become active when their target is published. The pinned
// route validator treats all its inputs as independent, immediately active rules.
const independent = (row: CmsRecord) => !String(row.values.ruleId).startsWith("slug:");
function checkRoutes(collectionId: string, rows: CmsRecord[]) {
  validateRouteChanges(collectionId, collectionId === "redirect-rules" ? rows.filter(independent) : rows,
    records.articles ?? [], (records["redirect-rules"] ?? []).filter(independent), "https://" + seedBrand.domain);
}
const restores = new Map<string, { input: string; ids: string[] }>();

// Older seed archives predate these switches. Treat absent flags like the
// database's false values, including when comparing a draft to its live copy.
for (const [id, keys] of Object.entries({
  "site-settings": ["allowStagingIndexing", "analyticsPaused", "blockAiSearch", "blockAiTraining", "hideLlmsTxt"],
  "page-settings": ["noindex"]
})) {
  for (const { liveValues, values: current } of records[id] ?? []) {
    for (const values of [current, liveValues]) {
      if (values) for (const key of keys) values[key] ??= false;
    }
  }
}
// The API stores every value in one normalised form; some samples leave a field
// out or write it another way (a plain link, media details in another order).
// Normalise both copies, or saving one field would make its neighbours differ
// from the live site.
for (const collection of mockRegistry().filter(hasPublishWorkflow)) {
  for (const { liveValues, values: current } of records[collection.id] ?? []) {
    for (const values of [current, liveValues]) {
      for (const field of values ? collection.fields.filter((candidate) => candidate.key in values || defaultValueForField(candidate) !== "") : []) {
        const value = values![field.key] ?? defaultValueForField(field);
        values![field.key] = createValidationCollector().attempt(() => validateFieldValue(field, value, false), value);
      }
    }
  }
}
// Shows a site from before settings were created with it.
if (globalThis.sessionStorage?.getItem("three-acts:mock-empty-settings")) records["site-settings"] = [];

// What a site sends from a form nobody has defined: any fields, numbers and lists included.
for (const [index, [name, email, answers]] of ([
  ["Naledi Dube", "naledi@example.com", { role: "Shop assistant", yearsOfExperience: 4, availableDays: ["Monday", "Thursday", "Saturday"], ownTransport: true }],
  ["Form respondent", "", { role: "Weekend barista", yearsOfExperience: 0, availableDays: ["Sunday"], ownTransport: false }]
] as const).entries()) {
  const at = new Date(Date.UTC(2026, 7, 28 - index, 9, 30)).toISOString();
  const fields = Object.entries(answers).map(([key, value]) => ({ key, label: key[0].toUpperCase() + key.slice(1).replace(/[A-Z]/g, (letter) => " " + letter.toLowerCase()), value }));
  (records["form-submissions"] ??= []).push({
    ...createEmptyRecord(getCollection("form-submissions")),
    id: `form-job-${index + 1}`, createdAt: at, modifiedAt: at, publishStatus: "not_published",
    values: { submittedBy: name, email, form: "custom-job-application", submittedAt: at, unread: "", customFields: JSON.stringify({ formLabel: "Job application", fields }) }
  });
}

/** Only the system action can assign a linked rule ID, just like the API. */
export async function createMockSlugRedirect(change: SlugChange) {
  const { collectionId, recordId, liveSlug, slug, replaceModifiedAt } = change;
  const field = getCollection(collectionId).fields.find(field => field.key === "slug");
  const paths = field?.type === "slug" && field.urlPrefix && slugPaths(field.urlPrefix, change);
  if (!paths) throw new CmsError("validation", "Choose a page with a new, valid slug.");
  const record = records[collectionId]?.find(row => row.id === recordId);
  if (record?.liveValues?.slug !== liveSlug || record.values.slug !== slug) {
    throw new CmsError("conflict", "The saved or published slug changed.");
  }
  const rules = records["redirect-rules"];
  const matches = matchingRedirects(rules, paths.sourcePath);
  const existing = matches[0];
  if (existing) {
    if (matches.length > 1 || existing.values.ruleId !== paths.ruleId || existing.values.statusCode !== "301") {
      throw new CmsError("conflict", "This path already has a rule. Review it in Settings → Redirects.");
    }
    if (existing.values.targetUrl === paths.targetUrl) return cloneRecord(existing);
    if (replaceModifiedAt !== existing.modifiedAt) throw new CmsError("conflict", "The redirect changed.");
    // Only a second confirmed slug change can revise a generated target.
    const updated = {
      ...existing, values: { ...existing.values, targetUrl: paths.targetUrl },
      modifiedAt: new Date(Math.max(Date.now(), Date.parse(existing.modifiedAt) + 1)).toISOString()
    };
    rules[rules.indexOf(existing)] = updated;
    return delay(cloneRecord(updated));
  }
  if (replaceModifiedAt) throw new CmsError("conflict", "The redirect was removed.");
  const rule = createEmptyRecord(getCollection("redirect-rules"));
  Object.assign(rule.values, paths, { statusCode: "301", permanent: true });
  rules.unshift(rule);
  return delay(cloneRecord(rule));
}

/** Project the latest saved mock values just as the authenticated API does.
 * Keep private operational collections, analytics and live snapshots out. */
export function mockPreviewSnapshot(target?: { collectionId: string; recordId: string }, features: readonly string[] = ["commerce"]) {
  const collections: Record<string, CmsRecord[]> = {};
  for (const collection of mockRegistry().filter(hasPublishWorkflow)) {
    if (!features.includes("commerce") && ["products", "product-categories"].includes(collection.id)) continue;
    const fields = collection.fields.filter(field => !field.key.startsWith("analytics"));
    collections[collection.id] = (records[collection.id] ?? [])
      .filter(row => row.publishStatus !== "not_published" || (target?.collectionId === collection.id && row.id === target.recordId))
      .map(({ id, createdAt, modifiedAt, publishStatus, values }) => ({
        id, createdAt, modifiedAt, publishStatus,
        values: Object.fromEntries(fields.filter(({ key }) => Object.hasOwn(values, key)).map(({ key }) => [key, values[key]]))
      }));
  }
  return collections;
}

/** Whether any item holds a value for a field, draft or live. Without a field, whether the collection has items. */
export function mockFieldInUse(collectionId: string, fieldKey?: string): boolean {
  const rows = records[collectionId] ?? [];
  if (fieldKey === undefined) return rows.length > 0;
  return rows.some((row) => [row.values, row.liveValues].some((values) => {
    const value = values?.[fieldKey];
    return value !== undefined && value !== null && value !== "";
  }));
}

/** What a field's saved items hold, for changes that depend on it. */
export const mockFieldValues = (collectionId: string, fieldKey: string) => fieldValues(records[collectionId] ?? [], fieldKey);

/** Every form with submissions, the most recent first. */
export function mockSeenForms(): SeenForm[] {
  const forms = new Map<string, SeenForm>();
  for (const { values, createdAt } of records["form-submissions"] ?? []) {
    const id = String(values.form ?? "");
    const entry = forms.get(id) ?? { id, count: 0, lastAt: createdAt };
    entry.count += 1;
    if (createdAt > entry.lastAt) entry.lastAt = createdAt;
    forms.set(id, entry);
  }
  return [...forms.values()].sort((left, right) => right.lastAt.localeCompare(left.lastAt));
}

export function mockUsage(): SiteUsage {
  const { "form-submissions": submissions = [], ...content } = records;
  const rows = Object.values(content).flat();
  return { records: rows.length, bytes: new TextEncoder().encode(JSON.stringify(rows)).length, submissions: submissions.length };
}

/**
 * Files the mock "stores" (uploads), and the deleted assets' files waiting for
 * the next live publish, matching the API’s file collection lifecycle.
 * Seeded assets use an external CDN and are never queued.
 */
const MOCK_STORAGE = "/mock-storage/";
const storedFiles = new Set<string>();
/** When each file's asset was deleted, and when the first publish after that started. */
const fileDeletions = new Map<string, { requestedAt: number; publishedAt?: number }>();

function libraryUses(url: string): boolean {
  return (records["media-library"] ?? []).some(({ values }) => assetFileUrls(values).some(file => assetAddress(file) === assetAddress(url)));
}

function queueAssetFile(asset: CmsRecord | undefined) {
  if (!asset) return;
  for (const url of assetFileUrls(asset.values)) {
    if (url.startsWith(MOCK_STORAGE) && !libraryUses(url)) fileDeletions.set(url.split(/[?#]/)[0], { requestedAt: Date.now() });
  }
}

function markFileDeletionsPublished(publishedAt: number) {
  for (const entry of fileDeletions.values()) if (entry.publishedAt === undefined && entry.requestedAt <= publishedAt) entry.publishedAt = publishedAt;
}

/** Deletes the files whose first publish after the delete started by `liveSince`, when the live content was read; a file back in the library stays. */
function collectDeletedFiles(liveSince: number) {
  for (const [url, { publishedAt }] of fileDeletions) {
    if (publishedAt === undefined || publishedAt > liveSince) continue;
    if (!libraryUses(url) && !mockFileInUse(records, url)) storedFiles.delete(url);
    fileDeletions.delete(url);
  }
}

function mockFileLinks(values: CmsRecord["values"]) {
  const links = new Set<string>();
  for (const value of Object.values(values)) {
    if (typeof value !== "string") continue;
    for (const [url] of value.replace(/\\+\//g, "/").matchAll(/\/mock-storage\/[^\s"'<>\\)\]},?#]+/g)) links.add(url);
  }
  return links;
}

function requireAvailableMockFiles(values: CmsRecord["values"], previous?: CmsRecord["values"]) {
  const links = mockFileLinks(values);
  if (previous && links.size) for (const url of mockFileLinks(previous)) links.delete(url);
  for (const url of links) {
    if (fileDeletions.has(url)) throw new CmsError("validation", "This file is queued for deletion. Upload it again or choose another file.");
  }
  return links;
}

export function assertRestorableMockAssets(values: CmsRecord["values"], previous?: CmsRecord["values"]) {
  for (const url of requireAvailableMockFiles(values, previous)) {
    if (!storedFiles.has(url)) throw new CmsError("validation", "A file used by this version is missing. Choose another version or upload the file again.");
  }
}

/** For tests: the queued files, and whether a file is still stored. */
export function mockFileDeletions(): string[] {
  return [...fileDeletions.keys()];
}

export function mockFileStored(url: string): boolean {
  return storedFiles.has(url);
}

function delay<T>(value: T, ms = 180): Promise<T> {
  return new Promise((resolve) => {
    window.setTimeout(() => resolve(value), ms);
  });
}

const backend = {
  name: "mock",

  data: {
    async listCollections() {
      return delay(
        mockRegistry().map((collection) => {
          const collectionRecords = records[collection.id] ?? [];
          return {
            ...collection,
            ...(collection.id === "form-submissions" ? { submissionAccess: "manage" as const } : {}),
            count: collectionRecords.length,
            // Only collections with a publish workflow can carry queued records —
            // mirrors the same check in publishQueued.
            queuedCount: hasPublishWorkflow(collection)
              ? collectionRecords.filter((record) => record.publishStatus === "queued_to_publish").length
              : 0
          };
        })
      );
    },

    async listRecords(collectionId: string, options?: ListRecordsOptions) {
      const collection = getCollection(collectionId);
      const all = (records[collectionId] ?? []).map(cloneRecord);
      const query = options?.search?.trim().toLowerCase();
      const matching = query ? all.filter((record) => matchesSearch(collection, record, query)) : all;
      const sorted = options?.sort ? sortRecords(matching, options.sort) : matching;
      const total = sorted.length;
      const offset = options?.offset ?? 0;
      const page = options?.limit !== undefined ? sorted.slice(offset, offset + options.limit) : sorted.slice(offset);

      return delay({ records: page, total });
    },

    async getRecord(collectionId: string, recordId: string) {
      getCollection(collectionId);
      const record = records[collectionId]?.find((item) => item.id === recordId);

      if (!record) {
        throw new CmsError("not_found", `Unknown record: ${recordId}`);
      }

      return delay(cloneRecord(record));
    },

    async saveRecord(collectionId: string, record: CmsRecord, options?: SaveRecordOptions) {
      const collection = assertWritable(getCollection(collectionId));
      const collectionRecords = records[collectionId] ?? [];
      const index = collectionRecords.findIndex((item) => item.id === record.id);

      if (index < 0) {
        // Unshifting an unknown id would resurrect a record deleted elsewhere.
        // createRecord and importRecords are the only creation paths.
        throw new CmsError("not_found", `Unknown record: ${record.id}`);
      }

      const stored = collectionRecords[index];
      if (collectionId === "page-settings" && stored.values.pagePath !== record.values.pagePath) {
        throw new CmsError("validation", "The website sets this page’s path.");
      }

      if (options?.expectedModifiedAt !== undefined && options.expectedModifiedAt !== stored.modifiedAt) {
        throw new CmsError("conflict", `${collection.label} record ${record.id} was changed elsewhere.`);
      }

      const values = { ...record.values };
      assertManagedPathsKept(collectionId, stored, values);
      // `format: "json"` fields must be "" or valid JSON on every save — check
      // the incoming values before a read-only field's are overwritten below,
      // so a malformed submission is rejected rather than silently discarded.
      for (const field of collection.fields) values[field.key] = preserveReadOnlyChildren(field, values[field.key], stored.values[field.key]);
      await assertValidFormats(collection, values, !hasPublishWorkflow(collection) || record.publishStatus === "published" || record.publishStatus === "queued_to_publish");

      // The site's system write path is the only one allowed to set a
      // read-only field's value; an editor save keeps whatever is already stored.
      for (const field of collection.fields) {
        if (isReadOnlyField(field)) {
          values[field.key] = stored.values[field.key];
        }
      }
      if (collectionId === "media-library") trackAssetReplacement(stored.values, values);
      applyComputedFields(collection, values, stored.values, stored.liveValues);

      const nextRecord: CmsRecord = {
        ...cloneRecord(stored),
        ...resolveSavedStatus(collection, stored, record.publishStatus, values),
        values,
        // Two mock writes can land in the same millisecond. A stale restore
        // must still see a different modification time on the second one.
        modifiedAt: new Date(Math.max(Date.now(), Date.parse(stored.modifiedAt) + 1)).toISOString()
      };

      validateUniqueFieldValues(collection, [nextRecord], collectionRecords);
      await assertReferencesKept(collection, stored.values, values, (referencing) => records[referencing.id] ?? []);
      // A restore, edit or delete can win the race while validation is pending.
      const current = records[collectionId];
      const position = current.indexOf(stored);
      if (position < 0) throw new CmsError("conflict", "This record changed during validation.");
      checkRoutes(collectionId, [nextRecord]);
      requireAvailableMockFiles(values, stored.values);
      const replacing = collectionId === "media-library" && stored.values.file !== values.file;
      // A site upload keeps its predecessor in file history. An arbitrary
      // external address must not bypass the in-use guard.
      if (replacing && !storedFiles.has(String(values.file))) requireUnusedMockAsset(records, stored);
      history.capture(collection, stored, nextRecord);
      current[position] = nextRecord;
      return delay(cloneRecord(nextRecord), 220);
    },

    async createRecord(collectionId: string, values?: Partial<Record<string, CmsRecordValue>>) {
      if (collectionId === "page-settings") throw new CmsError("unavailable", "Connect to a live website to add page settings.");
      const collection = assertCreatable(getCollection(collectionId));
      assertSingletonCapacity(collection, 1);
      const record = createEmptyRecord(collection);
      const defaultValues = { ...record.values };

      record.values = { ...record.values, ...collection.createDefaults, ...values };
      for (const field of collection.fields) {
        if (isReadOnlyField(field)) record.values[field.key] = defaultValues[field.key];
        else record.values[field.key] = preserveReadOnlyChildren(field, record.values[field.key], undefined);
      }
      applyComputedFields(collection, record.values);

      await assertValidFormats(collection, record.values);

      validateUniqueFieldValues(collection, [record], records[collectionId] ?? []);
      checkRoutes(collectionId, [record]);
      requireAvailableMockFiles(record.values);
      records[collectionId] = [record, ...(records[collectionId] ?? [])];
      return delay(cloneRecord(record), 160);
    },

    async deleteRecord(collectionId: string, recordId: string) {
      getCollection(collectionId);
      await assertTypedDeleteAllowed(mockRegistry(), collectionId, recordId, (source) => records[source.id] ?? []);
      // Intentionally does NOT call assertWritable: readonly collections still
      // allow delete ("view, export, delete only" — see CollectionMode in types.ts).
      const deleted = (records[collectionId] ?? []).find((item) => item.id === recordId);
      if (collectionId === "media-library" && deleted && assetFileUrls(deleted.values).some(url => mockFileInUse(records, url))) {
        throw new CmsError("validation", "This asset or a previous file is still in use. Update the affected records and publish any live changes before deleting it.");
      }
      records[collectionId] = (records[collectionId] ?? []).filter((item) => item.id !== recordId);
      history.forget(collectionId, recordId);
      // An asset leaves the library at once; its file waits for the next live publish.
      if (collectionId === "media-library") queueAssetFile(deleted);
      return delay(undefined, 160);
    },

    async importRecords(collectionId: string, rows: Array<Record<string, CmsRecordValue>>, options?: ImportRecordsOptions) {
      if (collectionId === "page-settings") throw new CmsError("validation", "Import updates by page URL.");
      // Form submissions are site-created but `importable`: a backup can be restored.
      const target = getCollection(collectionId);
      const collection = target.importable ? target : assertCreatable(target);
      const restore = options?.restore;
      if (restore && (collection.id !== "form-submissions" || !restore.id || restore.count < 1 || restore.count > 1000 ||
          rows.length !== (restore.checkOnly ? 0 : restore.count))) throw new CmsError("validation", "Invalid submission restore.");
      const input = restore && !restore.checkOnly ? await restoreDigest(rows) : "";
      const replay = () => {
        if (!restore) return null;
        const previous = restores.get(restore.id);
        const ids = new Set(previous?.ids ?? []);
        const found = (records[collectionId] ?? []).filter(({ id }) => ids.has(id));
        if (restore.checkOnly) return found;
        if (!previous) return null;
        if (found.length !== restore.count || previous.input !== input) throw new CmsError("conflict", "Check the previous import before starting another.");
        return found;
      };
      const previous = replay();
      if (previous) return delay(previous.map(cloneRecord));
      // Normalize simulated downloads before the shared gallery validator runs.
      // Wait until the row is accepted before adding anything to Assets.
      const downloads = new Map<string, { src: string; fileName: string }[]>();
      const imported = await Promise.all(rows.map(async (row) => {
        const base = createEmptyRecord(collection, generateId(collection.id));
        const values = { ...base.values };

        for (const field of collection.fields) {
          // Readonly fields are system-generated ids: importing them would let a
          // re-imported export duplicate an existing record's id.
          if (field.type === "readonly") {
            continue;
          }

          if (field.key in row && !isReadOnlyField(field)) {
            const raw = row[field.key];
            if (options?.downloadImages && (field.type === "image" || field.type === "image-gallery") && typeof raw === "string" && /^https?:\/\//i.test(raw.trim())) {
              const src = raw.trim();
              if (!/^https:\/\//i.test(src)) throw new CmsError("validation", "Only https image links can be downloaded.");
              let fileName: string;
              try {
                fileName = decodeURIComponent(new URL(src).pathname.split("/").filter(Boolean).pop() ?? "") || "image";
              } catch {
                throw new CmsError("validation", "Check the image link.");
              }
              const image = { src, fileName };
              downloads.set(base.id, [...(downloads.get(base.id) ?? []), image]);
              values[field.key] = field.type === "image-gallery" ? serializeImageGallery([image]) : serializeImageValue(image);
            } else {
              values[field.key] = coerceValue(field, raw);
            }
          }
        }
        for (const field of collection.fields) values[field.key] = preserveReadOnlyChildren(field, values[field.key], undefined);
        applyComputedFields(collection, values);
        // A restored submission gets the id the site gives every submission, and keeps its original date.
        let createdAt = base.createdAt;
        let validationCollection = collection;
        if (collection.id === "form-submissions") {
          values.submissionId = `sub_${base.id}`;
          const received = typeof values.submittedAt === "string" ? Date.parse(values.submittedAt) : Number.NaN;
          if (Number.isFinite(received) && received <= Date.now()) createdAt = new Date(received).toISOString();
          const formId = values.form;
          if (isCustomFormId(formId)) {
            const snapshot = parseSubmissionSnapshot(row.customFields);
            if (!snapshot) throw new CmsError("validation", "Configured answers must contain a valid form response snapshot.");
            values.customFields = JSON.stringify(snapshot);
            validationCollection = {
              ...collection,
              fields: collection.fields.map((field) => field.key === "form" && field.type === "select" && !field.options.some(({ value }) => value === formId)
                ? { ...field, options: [...field.options, { label: snapshot.formLabel, value: formId }] }
                : field)
            };
          } else if (row.customFields) {
            throw new CmsError("validation", "Only a custom form can have configured answers.");
          }
        }

        await assertValidFormats(validationCollection, values, !hasPublishWorkflow(collection));
        // Generic checkbox validation defaults null to false. Legacy consent may be unknown.
        if (collection.id === "form-submissions" && row.consent == null) values.consent = null;

        return { ...base, createdAt, values };
      }));

      const kept = options?.onExisting === "skip" ? withoutExistingUniqueValues(collection, imported, records[collectionId] ?? []).kept : imported;
      assertSingletonCapacity(collection, kept.length);
      validateUniqueFieldValues(collection, kept, records[collectionId] ?? []);
      checkRoutes(collectionId, kept);
      for (const row of kept) requireAvailableMockFiles(row.values);
      const racing = replay();
      if (racing) return delay(racing.map(cloneRecord));
      for (const row of kept) {
        for (const image of downloads.get(row.id) ?? []) mockLibraryAsset(image.src, image.fileName);
      }
      if (restore) restores.set(restore.id, { input, ids: kept.map(({ id }) => id) });
      records[collectionId] = [...kept, ...(records[collectionId] ?? [])];
      return delay(kept.map(cloneRecord), 260);
    },

    async importUpdates(collectionId: string, matchField: string, rows: Array<Record<string, CmsRecordValue>>) {
      const collection = assertWritable(getCollection(collectionId));
      const match = collection.fields.find((field) => field.key === matchField);
      if (!match) {
        throw new CmsError("validation", `${collection.label} has no ${matchField} field to match rows by.`);
      }
      if (!isUniqueField(match)) {
        throw new CmsError("validation", `${collection.label} can’t match rows by ${match.label}: it isn’t unique.`);
      }
      const current = records[collectionId] ?? [];
      const matches = matchImportRows(current, matchField, rows, match.type === "text" && match.commerce === "discount-code" ? discountCodeKey : undefined);
      // Every row is checked before any record changes, as on the server.
      const updates = new Map<string, Record<string, CmsRecordValue>>();
      let unmatched = 0;
      for (const [index, row] of rows.entries()) {
        const record = matches[index];
        if (!record) {
          unmatched += 1;
          continue;
        }
        const values = { ...(updates.get(record.id) ?? record.values) };
        for (const field of collection.fields) {
          if (field.key === matchField || !(field.key in row) || isReadOnlyField(field)) continue;
          try {
            values[field.key] = coerceValue(field, row[field.key]);
          } catch (error) {
            throw new CmsError("validation", `Import row ${index + 1}: ${error instanceof Error ? error.message : "Invalid value."}`);
          }
        }
        const publishStatus = hasPublishWorkflow(collection) ? importUpdateStatus(record.publishStatus) : record.publishStatus;
        assertManagedPathsKept(collectionId, record, values);
        await assertValidFormats(collection, values, !hasPublishWorkflow(collection) || publishStatus === "published" || publishStatus === "queued_to_publish");
        updates.set(record.id, values);
      }
      validateUniqueFieldValues(collection, [...updates].map(([id, values]) => ({ id, values })), current);
      checkRoutes(collectionId, current.filter(({ id }) => updates.has(id)).map((row) => ({ ...row, values: updates.get(row.id)! })));
      const saved: CmsRecord[] = [];
      for (const [id, values] of updates) {
        const stored = current.find((record) => record.id === id)!;
        const publishStatus = hasPublishWorkflow(collection) ? importUpdateStatus(stored.publishStatus) : stored.publishStatus;
        saved.push(await backend.data.saveRecord(collectionId, { ...cloneRecord(stored), publishStatus, values }));
      }
      return delay({ records: saved, unmatched }, 120);
    },

    async publishQueued(collectionId?: string, reviewed?: ReviewedRecord[], target: PublishTarget = "production", version?: string, scope?: PublishScope) {
      if (scope === "selected" && !reviewed?.length) throw new CmsError("validation", "Review at least one saved change.");
      if (version && (await backend.publishing.get()).environments?.[target]?.version !== version) {
        throw new CmsError("conflict", "Review the publishing setup again.");
      }
      const targets = (collectionId ? [getCollection(collectionId)] : mockRegistry()).filter(hasPublishWorkflow);
      const key = ({ collectionId, id, modifiedAt }: ReviewedRecord) => JSON.stringify([collectionId, id, modifiedAt]);
      const expected = new Set(reviewed?.map(key));
      const planned = () => targets.flatMap(collection =>
        (records[collection.id] ?? []).filter(row => scope === "selected"
          ? ["draft", "queued_to_publish"].includes(row.publishStatus) && expected.has(key({ collectionId: collection.id, ...row }))
          : row.publishStatus === "queued_to_publish" || (scope === "preview" && expected.has(key({ collectionId: collection.id, ...row })))
        ).map(row => ({ collection, row, collectionId: collection.id, id: row.id, modifiedAt: row.modifiedAt }))
      );
      const queued = planned();
      const stale = () => new CmsError("conflict", "The queue changed. Review it again before publishing.");
      if (scope === "preview") {
        const found = new Set(queued.map(key));
        if (target !== "staging" || !version || !reviewed || reviewed.length > 1) throw new CmsError("validation", "A preview needs the staging destination, its version and up to one reviewed item.");
        if (reviewed.some(item => !found.has(key(item)))) throw new CmsError("conflict", "This item changed. Refresh it before previewing.");
      } else if (reviewed && (expected.size !== reviewed.length || reviewed.length !== queued.length || queued.some(row => !expected.has(key(row))))) {
        throw stale();
      }

      // Stage over live versions, even when unrelated items have queued edits.
      const normalized = new Map<CmsRecord, CmsRecord["values"]>();
      for (const { collection, row } of queued) {
        const values = { ...row.values };
        await assertValidFormats(collection, values, true);
        normalized.set(row, values);
      }
      const overlay: Record<string, CmsRecord[]> = {};
      for (const collection of mockRegistry().filter(hasPublishWorkflow)) {
        const all = records[collection.id] ?? [];
        const changes = all.filter(row => normalized.has(row));
        validateUniqueFieldValues(collection, changes, all);
        overlay[collection.id] = all.flatMap(row => {
          const values = normalized.get(row) ?? row.liveValues;
          return values ? [{ ...row, values: { ...values }, liveValues: null, publishStatus: "published" as const }] : [];
        });
        validateUniqueFieldValues(collection, changes, overlay[collection.id]);
      }
      for (const { collection, row } of queued) {
        if (row.liveValues) await assertReferencesKept(collection, row.liveValues, row.values, related => overlay[related.id] ?? records[related.id] ?? []);
        await validateReferences(collection.fields, row.values, async (id, recordId) =>
          (overlay[id] ?? []).some(candidate => candidate.id === recordId));
        for (const field of collection.fields) {
          const reference = "reference" in field && field.reference;
          const value = row.values[field.key];
          if (reference && value && !overlay[reference.collectionId]?.some(candidate => candidate.values[reference.valueField] === value)) {
            throw new CmsError("validation", `${field.label} “${value}” isn't on the site. Publish the referenced item first or review both items together.`);
          }
        }
      }

      const current = planned();
      if (current.length !== queued.length || current.some(({ row }) => !normalized.has(row))) throw stale();
      // Validate the release that will actually be sent, including selected
      // drafts and the still-live versions of unselected queued articles.
      validateArticleRoutes(overlay.articles ?? [], (records["redirect-rules"] ?? []).filter(independent), "https://" + seedBrand.domain);
      if (scope !== "preview") assertNotScheduled(queued, target);
      if (target === "staging") {
        captureMockStage(overlay, records["redirect-rules"]);
        // A preview shows unreviewed work, so it's never a version to go back to.
        if (scope !== "preview") siteHistory.capture({ event: "staging", items: versionItems(overlay) });
        return delay({ published: queued.length }, 200);
      }
      const published = queued.length;
      for (const [row, values] of normalized) {
        row.values = values;
        row.publishStatus = "published";
        row.liveValues = { ...values };
        row.modifiedAt = new Date(Math.max(Date.now(), Date.parse(row.modifiedAt) + 1)).toISOString();
      }

      siteHistory.capture({ event: isScheduledPublish(reviewed) ? "scheduled" : "production" });

      // Without a site to rebuild the new snapshot is live now; otherwise the READY deployment collects.
      const publishedAt = Date.now();
      markFileDeletionsPublished(publishedAt);
      if (!mockDeployConfigured()) collectDeletedFiles(publishedAt);
      return delay({ published }, 200);
    },

    async setPublishStatus(collectionId: string, recordIds: string[], status: Exclude<PublishStatus, "published">) {
      const collection = assertWritable(getCollection(collectionId));

      if (!hasPublishWorkflow(collection)) {
        throw new CmsError("validation", `${collection.label} has no publish workflow.`);
      }

      if (status !== "queued_to_publish" && status !== "draft" && status !== "not_published") {
        throw new CmsError("validation", "publishStatus must be 'queued_to_publish', 'draft', or 'not_published'.");
      }

      const idSet = new Set(recordIds);
      for (const id of idSet) {
        if (!(records[collectionId] ?? []).some((record) => record.id === id)) throw new CmsError("not_found", `Unknown record: ${id}`);
      }
      const now = new Date().toISOString();
      const updatedById = new Map<string, CmsRecord>();
      const normalizedById = new Map<string, Record<string, CmsRecordValue>>();

      if (status === "queued_to_publish") {
        // Validate the complete selection before mutating any record; a
        // refusal names every failing item.
        const selected = (records[collectionId] ?? []).filter((record) => idSet.has(record.id));
        await assertRecordsValidAsync(collection, selected, async (record) => {
          const values = { ...record.values };
          await assertValidFormats(collection, values, true);
          normalizedById.set(record.id, values);
        });
      }

      if (status === "queued_to_publish") {
        validateUniqueFieldValues(collection, (records[collectionId] ?? []).filter((record) => idSet.has(record.id)), records[collectionId] ?? []);
        if (collectionId === "articles") checkRoutes(collectionId, (records.articles ?? []).filter((record) => idSet.has(record.id)).map((row) => ({ ...row, publishStatus: status })));
      }

      records[collectionId] = (records[collectionId] ?? []).map((record) => {
        if (!idSet.has(record.id)) {
          return record;
        }

        // Unpublishing takes the record off the site: its live snapshot goes too.
        const nextRecord: CmsRecord =
          status === "not_published"
            ? { ...record, publishStatus: status, liveValues: null, modifiedAt: now }
            : { ...record, values: normalizedById.get(record.id) ?? record.values, publishStatus: status, modifiedAt: now };
        updatedById.set(record.id, nextRecord);
        return nextRecord;
      });

      const updated = recordIds.filter((id) => updatedById.has(id)).map((id) => cloneRecord(updatedById.get(id) as CmsRecord));

      return delay(updated, 200);
    }
  },

  people: createMockPeople(records),

  publishing: createMockPublishing(countPublished, collectDeletedFiles),

  storage: {
    async uploadAsset(collectionId: string, fieldKey: string, file: File) {
      const collection = assertWritable(getCollection(collectionId));
      const field = resolveFieldPath(collection.fields, fieldKey);

      if (!field || (field.type !== "asset" && field.type !== "image" && field.type !== "image-gallery" && field.type !== "video" && field.type !== "file" && (field.type !== "link" || !field.bucket))) {
        throw new CmsError("validation", `Field is not an asset field: ${fieldKey}`);
      }

      if ((field.type === "image" || field.type === "image-gallery") && file.type && !file.type.startsWith("image/")) {
        throw new CmsError("validation", `${field.label} only accepts images.`);
      }
      if (field.type === "video" && file.type && !file.type.startsWith("video/")) {
        throw new CmsError("validation", `${field.label} only accepts videos.`);
      }
      if ((field.type === "video" || field.type === "file" || field.type === "link") && !matchesAccept(file, field.accept)) {
        throw new CmsError("validation", `${field.label} does not accept this file type.`);
      }
      if (file.size <= 0 || file.size > MAX_ASSET_UPLOAD_BYTES) {
        throw new CmsError("validation", `File exceeds the ${MAX_ASSET_UPLOAD_BYTES / (1024 * 1024)} MiB upload limit.`);
      }

      const bucket = (field as { bucket: string }).bucket;
      const safeName = file.name.toLowerCase().replace(/[^a-z0-9.]+/g, "-");
      const path = `${bucket}/${collection.tableName}/${fieldKey}/${crypto.randomUUID()}-${safeName}`;
      const result: AssetUploadResult = {
        path, url: `${MOCK_STORAGE}${path}`,
        fileName: file.name,
        size: file.size
      };
      storedFiles.add(result.url);

      return delay(result, 260);
    }
  }
};

// Wrap the public methods once. Import updates call the internal save in the same lock.
function guardReferences<A extends unknown[], T>(change: (id: string, ...args: A) => Promise<T>) {
  return async (id: string, ...args: A) =>
    withTypedReferenceLock(records, mockRegistry(), getCollection(id), () => change(id, ...args));
}

/**
 * The mock backend. Every method can be made to fail like a dropped
 * connection from sessionStorage (`three-acts:mock-fail`, see mock-faults).
 */
export const mockCmsBackend: CmsBackend = {
  ...backend,
  data: withMockFailures({
    ...backend.data,
    createRecord: guardReferences(backend.data.createRecord),
    saveRecord: guardReferences(backend.data.saveRecord),
    deleteRecord: guardReferences(backend.data.deleteRecord),
    importRecords: guardReferences(backend.data.importRecords),
    importUpdates: guardReferences(backend.data.importUpdates)
  }),
  people: withMockFailures(backend.people, "people."),
  publishing: withMockFailures(backend.publishing, "publishing."),
  storage: withMockFailures(backend.storage, "storage.")
};

const history = createMockHistory(getCollection, mockCmsBackend.data, assertRestorableMockAssets);
export const mockVersionHistory = history.client;

/** Collections a version keeps: what's published, with the redirects and files that were live. */
const versionCollections = () => mockRegistry().filter((collection) => hasPublishWorkflow(collection) || ["redirects", "media"].includes(collection.settingsView ?? ""));
const itemsOf = (collection: string, rows: CmsRecord[] = []): PublishedItem[] => rows.flatMap(({ id, liveValues, publishStatus, values }) => {
  const live = liveValues ?? (publishStatus === "published" || collection === "redirect-rules" ? values : null);
  return live ? [{ collection, id, values: live }] : [];
});
/** `overlay` holds what staging shows instead of the live site. */
const versionItems = (overlay: Record<string, CmsRecord[]> = {}) => versionCollections().flatMap(({ id }) => itemsOf(id, overlay[id] ?? records[id]));

/** The shop's own collections: a restore changes content, never what's sold. */
const SHOP_CONTENT = new Set(["products", "product-categories"]);

const isRedirects = ({ id }: CmsCollection) => id === "redirect-rules";

/**
 * Puts a version's content on the live site. Changes nobody published are
 * replaced too, or the next publish would undo the restore; they stay in the
 * item's history. Items added since stop being live, and redirects added since go.
 */
function restoreContent(items: PublishedItem[]) {
  for (const collection of mockRegistry().filter((entry) => (hasPublishWorkflow(entry) || isRedirects(entry)) && !SHOP_CONTENT.has(entry.id))) {
    const wanted = new Map(items.filter((item) => item.collection === collection.id).map((item) => [item.id, item.values]));
    const kept = (records[collection.id] ?? []).flatMap((row): CmsRecord[] => {
      const restored = wanted.get(row.id);
      wanted.delete(row.id);
      const modifiedAt = new Date(Math.max(Date.now(), Date.parse(row.modifiedAt) + 1)).toISOString();
      if (!restored) {
        if (isRedirects(collection)) return [];
        const isLive = Boolean(row.liveValues) || row.publishStatus === "published";
        return [isLive ? { ...row, liveValues: null, publishStatus: "not_published", modifiedAt } : row];
      }
      if (isRedirects(collection)) {
        const { hits, lastHitAt } = row.values;
        return [{ ...row, values: { ...restored, hits, lastHitAt }, modifiedAt }];
      }
      const next: CmsRecord = { ...row, values: { ...restored }, liveValues: { ...restored }, publishStatus: "published", modifiedAt };
      history.capture(collection, row, next);
      return [next];
    });
    const deleted = [...wanted].map(([id, values]): CmsRecord => {
      const recreated = { ...createEmptyRecord(collection), id, values: { ...values } };
      return isRedirects(collection) ? recreated : { ...recreated, liveValues: { ...values }, publishStatus: "published" };
    });
    records[collection.id] = [...kept, ...deleted];
  }
}

const siteHistory = createMockSiteHistory({ actor: () => mockAuthClient.getUser()?.id ?? null, apply: restoreContent, live: versionItems });
export const mockSiteHistory = withMockFailures<SiteHistory>({
  versions: async (...page) => delay(await siteHistory.client.versions(...page)),
  restore: async (...version) => delay(await siteHistory.client.restore(...version), 800)
}, "siteHistory.");
{
  // Earlier publishes, oldest first. Halfway, an article was renamed and a testimonial deleted.
  const items = structuredClone(versionItems());
  const article = items.find(({ collection }) => collection === "articles");
  if (article) article.values.title = `${article.values.title} (first version)`;
  const testimonial = items.find(({ collection }) => collection === "testimonials");
  if (testimonial) items.push({ ...testimonial, id: "testimonial-since-deleted", values: { ...testimonial.values, customerName: "Imani Clarke" } });
  const earlier: [daysAgo: number, event: PublishEvent, actor: string | null][] = [
    [24, "automatic", null], [21, "scheduled", "person-hannah"], [18, "staging", "person-cameron"], [13, "production", "person-daniel"],
    [11, "staging", "person-hannah"], [9, "production", "person-cameron"], [6, "automatic", null], [4, "scheduled", "person-daniel"],
    [1.1, "staging", "person-hannah"], [1, "production", "person-cameron"]
  ];
  for (const [daysAgo, event, actor] of earlier) {
    siteHistory.capture({ actor, event, publishedAt: new Date(Date.now() - daysAgo * 86_400_000).toISOString(), items: daysAgo > 8 ? items : versionItems() });
  }
}

/** What the live site holds, as the publishing settings count it: published pages and every other published record. */
function countPublished(): { records: number; pages: number } {
  let published = 0;
  let pages = 0;
  for (const collection of mockRegistry()) {
    if (!hasPublishWorkflow(collection) || collection.settingsView === "site") continue;
    // Live: published, or re-queued / drafted with the published snapshot still serving.
    const count = (records[collection.id] ?? []).filter((record) => record.publishStatus === "published" || record.liveValues).length;
    if (collection.settingsView === "pages") pages += count;
    else published += count;
  }
  return { records: published, pages };
}

function cloneRecord(record: CmsRecord): CmsRecord {
  return { ...record, values: { ...record.values }, liveValues: record.liveValues ? { ...record.liveValues } : (record.liveValues ?? null) };
}

function getCollection(collectionId: string): CmsCollection {
  const collection = mockRegistry().find((item) => item.id === collectionId);

  if (!collection) {
    throw new CmsError("not_found", `Unknown collection: ${collectionId}`);
  }

  return collection;
}

/** Enforce the collection contract: read-only collections reject editor writes. */
function assertWritable(collection: CmsCollection) {
  if (collection.mode === "readonly") {
    throw new CmsError("readonly", `${collection.label} is read-only: records are created by the site, not editors.`);
  }

  return collection;
}

/** An image an import linked, added to Assets (the media library) as an upload would be. */
function mockLibraryAsset(url: string, fileName: string) {
  const library = mockRegistry().find(({ id }) => id === "media-library");
  if (!library) return;
  const asset = createEmptyRecord(library, generateId(library.id));
  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  asset.values = {
    ...asset.values,
    assetName: fileName,
    altText: "",
    license: "owned",
    sensitive: false,
    file: url,
    fileType: extension === "png" ? "image/png" : extension === "webp" ? "image/webp" : extension === "gif" ? "image/gif" : "image/jpeg",
    fileSize: 0,
    uploadedAt: new Date().toISOString()
  };
  records[library.id] = [asset, ...(records[library.id] ?? [])];
}

/** Enforce record-source gating: only collections editors can create into accept a create or import. */
function assertCreatable(collection: CmsCollection): CmsCollection {
  if (!canCreateRecords(collection)) {
    throw new CmsError("forbidden", `${collection.label} records are created by the site, not the CMS.`);
  }

  return collection;
}

/** Shared field rules keep the mock and REST editing contracts aligned. */
async function assertValidFormats(collection: CmsCollection, values: Record<string, CmsRecordValue>, enforceRequired = false) {
  const issues = createValidationCollector();
  for (const field of collection.fields) {
    values[field.key] = issues.attempt(() => validateFieldValue(field, preserveReadOnlyChildren(field, values[field.key], values[field.key]), enforceRequired), values[field.key]);
  }
  if (enforceRequired) issues.attempt(() => validateStockAvailability(collection, values), undefined);
  issues.throwIfAny();
  await validateReferences(collection.fields, values, async (targetCollectionId, id) => (records[targetCollectionId] ?? []).some(record => record.id === id));
}

async function assertRecordsValidAsync(collection: CmsCollection, selected: CmsRecord[], validate: (record: CmsRecord) => Promise<void>) {
  const results = await Promise.allSettled(selected.map(validate));
  const refusals = results.flatMap((result, index) => {
    if (result.status !== "rejected" || !(result.reason instanceof CmsError) || result.reason.code !== "validation") return [];
    const record = selected[index];
    const title = String((collection.titleField ? record.values[collection.titleField] : "") || "Untitled");
    return [{ id: record.id, title, message: result.reason.message }];
  });
  const unexpected = results.find((result) => result.status === "rejected" && (!(result.reason instanceof CmsError) || result.reason.code !== "validation"));
  if (unexpected?.status === "rejected") throw unexpected.reason;
  if (refusals.length) throw new CmsError("validation", `${refusals.length} ${refusals.length === 1 ? "item" : "items"} can't be queued. ${refusals.map((item) => `${item.title}: ${item.message.replace(/\.$/, "")}`).join("; ")}.`, { details: { records: refusals } });
}

/** Mirrors the API: singleton collections (site settings) hold at most one record. */
function assertSingletonCapacity(collection: CmsCollection, incoming: number) {
  if (!collection.singleton || incoming === 0) {
    return;
  }

  const existing = (records[collection.id] ?? []).length;

  if (existing + incoming > 1) {
    throw new CmsError(
      "validation",
      existing > 0
        ? `${collection.label} already has a record. Edit the existing record instead of creating another.`
        : `${collection.label} holds a single record; import at most one row.`,
      { details: { singleton: true } }
    );
  }
}

/** Case-insensitive match over the record's display title and its string values. */
function matchesSearch(collection: CmsCollection, record: CmsRecord, query: string): boolean {
  const titleKey = collection.titleField ?? "name";
  const fallback = record.values.name || record.values.title || record.id;
  const title = String(record.values[titleKey] || fallback).toLowerCase();

  if (title.includes(query)) {
    return true;
  }

  return Object.values(record.values).some((value) => {
    if (typeof value === "boolean" || value === null || value === undefined) {
      return false;
    }

    return String(value).toLowerCase().includes(query);
  });
}

function fieldValue(record: CmsRecord, key: string): CmsRecordValue {
  if (key === "id" || key === "publishStatus" || key === "createdAt" || key === "modifiedAt") {
    return record[key];
  }

  return record.values[key];
}

function sortRecords(records: CmsRecord[], sort: { key: string; direction: "asc" | "desc" }): CmsRecord[] {
  const factor = sort.direction === "desc" ? -1 : 1;

  return [...records].sort((a, b) => {
    const aValue = fieldValue(a, sort.key);
    const bValue = fieldValue(b, sort.key);

    if ((aValue ?? null) === (bValue ?? null)) {
      return 0;
    }

    if (aValue === null || aValue === undefined) {
      return 1;
    }

    if (bValue === null || bValue === undefined) {
      return -1;
    }

    if (typeof aValue === "number" && typeof bValue === "number") {
      return (aValue - bValue) * factor;
    }

    return String(aValue).localeCompare(String(bValue)) * factor;
  });
}

let idCounter = 0;

/** crypto.randomUUID() when available; otherwise a monotonic counter + timestamp fallback. */
function generateId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  idCounter += 1;
  return `${prefix}-${Date.now()}-${idCounter}`;
}

function createEmptyRecord(collection: CmsCollection, id = generateId(collection.id)): CmsRecord {
  const values = collection.fields.reduce<Record<string, CmsRecordValue>>((nextValues, field) => {
    if (field.type === "boolean") {
      nextValues[field.key] = false;
    } else if (field.type === "number") {
      nextValues[field.key] = 0;
    } else if (field.type === "readonly" && field.key.toLowerCase().includes("id")) {
      nextValues[field.key] = id;
    } else {
      nextValues[field.key] = "";
    }

    const defaultValue = collection.createDefaults?.[field.key];
    if (!isReadOnlyField(field) && defaultValue !== undefined) nextValues[field.key] = defaultValue;
    return nextValues;
  }, {});

  const now = new Date().toISOString();

  return {
    id,
    publishStatus: "not_published",
    createdAt: now,
    modifiedAt: now,
    values,
    liveValues: null
  };
}

function coerceValue(field: CmsField, value: CmsRecordValue): CmsRecordValue {
  if (value === null || value === undefined) {
    return value;
  }

  const text = String(value).trim();

  if (field.type === "boolean") {
    const normalized = text.toLowerCase();

    if (normalized === "true" || normalized === "1" || normalized === "yes") {
      return true;
    }

    // Explicit falsy set: "no"/"false"/"0"/"" (and anything else unrecognized).
    return false;
  }

  if (field.type === "number") {
    // Strip thousands separators, currency symbols, and whitespace (e.g. "$1,234.50") before parsing.
    const cleaned = text.replace(/[^0-9.-]/g, "");
    const parsed = Number(cleaned);

    // Keep the original value so validation can catch it, rather than silently coercing to 0.
    return cleaned === "" || Number.isNaN(parsed) ? value : parsed;
  }

  if (field.type === "select") {
    const selectField = field as SelectField;
    const exactMatch = selectField.options.find((option) => option.value === text);

    if (exactMatch) {
      return exactMatch.value;
    }

    const lowered = text.toLowerCase();
    const looseMatch = selectField.options.find(
      (option) => option.value.toLowerCase() === lowered || option.label.toLowerCase() === lowered
    );

    return looseMatch ? looseMatch.value : value;
  }

  if (field.type === "datetime") {
    return normalizeDateTime(value);
  }

  return value;
}
