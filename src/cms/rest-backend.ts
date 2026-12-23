import { ApiRequestError } from "@three-acts/sdk";
import { CmsError, cmsApiPaths, listRecordsQuery, MAX_DIRECT_ASSET_UPLOAD_BYTES } from "./types";
import type {
  AssetUploadResult,
  CmsBackend,
  CmsCollectionSummary,
  CmsErrorCode,
  CmsRecord,
  CmsRecordValue,
  CreateRecordBody,
  CustomerDataReview,
  CustomerReviewQuery,
  ImportPeopleBody,
  ImportPeopleResult,
  ImportRecordsBody,
  ImportRecordsOptions,
  ImportUpdateResult,
  InvitePeopleBody,
  InvitePeopleResult,
  JournalRebuildFailure,
  JournalWriteResult,
  ListRecordsOptions,
  ListRecordsResult,
  LocalReleaseStatus,
  PrepareAssetUploadBody,
  PreparedAssetUpload,
  PublishBody,
  PublishScope,
  PublishStatus,
  PublishTarget,
  ReportJournalFailures,
  SaveRecordBody,
  SaveRecordOptions,
  SetPublishStatusBody,
  SiteDeployStatus,
  SiteDeployStatusQuery,
  SiteDeployTrigger,
  SitePerson,
  SitePersonAction,
  SitePersonActionResult,
  SitePersonImport,
  SitePublishing,
  UploadAssetBody
} from "./types";
import { readFileAsBase64 } from "../lib/read-file";

export type RestCmsBackendOptions = {
  apiFetch: <TData>(path: `/${string}`, init?: RequestInit) => Promise<TData>;
};

const KNOWN_CODES = new Set<CmsErrorCode>([
  "not_found",
  "validation",
  "conflict",
  "forbidden",
  "unauthorized",
  "readonly",
  "unavailable",
  "unknown"
]);

function toCmsErrorCode(code: string): CmsErrorCode {
  return KNOWN_CODES.has(code as CmsErrorCode) ? (code as CmsErrorCode) : "unknown";
}

/** Maps a shared-client failure onto the typed error the rest of the CMS branches on. */
function toCmsError(error: unknown): CmsError {
  if (error instanceof CmsError) {
    return error;
  }

  if (error instanceof ApiRequestError) {
    if (error.kind === "api") {
      // Keep the envelope's `details` (e.g. `{ field }` on a validation error).
      const { details } = error;
      const mapped = new CmsError(toCmsErrorCode(error.code), error.message, details === undefined ? { status: error.status } : { status: error.status, details });
      // The wording is chosen from how the request failed (describeCmsError).
      return Object.assign(mapped, { cause: error });
    }

    // network / timeout / unreadable: the API never gave us a usable answer.
    return Object.assign(new CmsError("unavailable", error.message, { status: error.status }), { cause: error });
  }

  return new CmsError("unknown", error instanceof Error ? error.message : "API request failed.");
}

function jsonInit(body: unknown, method: "POST" | "PUT" = "POST"): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  };
}

async function putAsset(target: Extract<PreparedAssetUpload, { mode: "direct" }>, file: File): Promise<AssetUploadResult> {
  let response: Response;
  try {
    response = await fetch(target.uploadUrl, {
      method: "PUT",
      headers: target.headers,
      body: file,
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(10 * 60 * 1000)
    });
  } catch {
    throw new CmsError("unavailable", "Could not upload to Cloudflare. Check your connection and try again.");
  }
  if (!response.ok) {
    throw new CmsError("unavailable", `Cloudflare did not accept the upload (HTTP ${response.status}). Try again.`);
  }
  return target.asset;
}

/**
 * Backend that talks to the platform’s `/api/cms/*` endpoints (see `cmsApiPaths` in
 * `@three-acts/authoring/cms`) through the injected `apiFetch`, which already
 * attaches the bearer token, the timeout and the envelope parsing. Failures
 * arrive as `ApiRequestError` and are mapped onto `CmsError` codes here so the
 * workspace logic stays backend-agnostic.
 */
export function createRestCmsBackend(options: RestCmsBackendOptions): CmsBackend {
  async function cmsRequest<TData>(path: `/${string}`, init?: RequestInit): Promise<TData> {
    try {
      return await options.apiFetch<TData>(path, init);
    } catch (error) {
      throw toCmsError(error);
    }
  }

  async function journalWrite<T extends object>(collection: string, path: `/${string}`, init: RequestInit, report?: ReportJournalFailures) {
    if (!report || !["articles", "authors", "article-categories"].includes(collection)) return cmsRequest<T>(path, init);
    const result = await cmsRequest<JournalWriteResult<T>>(`${path}?journalDelivery=1`, init);
    if ("committed" in result) {
      report(result.journalRebuildFailures);
      return result.committed;
    }
    return result;
  }

  const publishingPath = (target?: PublishTarget) =>
    target ? `${cmsApiPaths.publishing()}/${target}` as const : cmsApiPaths.publishing();

  return {
    name: "rest",

    data: {
      markSubmissionRead(recordId: string) {
        return cmsRequest<CmsRecord>(cmsApiPaths.record("form-submissions", recordId), jsonInit({ action: "mark-read" }));
      },

      listCollections() {
        return cmsRequest<CmsCollectionSummary[]>(cmsApiPaths.collections());
      },

      listRecords(collectionId: string, listOptions?: ListRecordsOptions) {
        const path = `${cmsApiPaths.records(collectionId)}${listRecordsQuery(listOptions)}` as `/${string}`;
        return cmsRequest<ListRecordsResult>(path);
      },

      getRecord(collectionId: string, recordId: string) {
        return cmsRequest<CmsRecord>(cmsApiPaths.record(collectionId, recordId));
      },

      createRecord(collectionId: string, values?: Partial<Record<string, CmsRecordValue>>) {
        const body: CreateRecordBody = { values };
        return cmsRequest<CmsRecord>(cmsApiPaths.records(collectionId), jsonInit(body));
      },

      saveRecord(collectionId: string, record: CmsRecord, saveOptions?: SaveRecordOptions) {
        const body: SaveRecordBody = { record, expectedModifiedAt: saveOptions?.expectedModifiedAt };
        return journalWrite<CmsRecord>(collectionId, cmsApiPaths.record(collectionId, record.id), jsonInit(body, "PUT"),
          record.publishStatus === "not_published" ? saveOptions?.onJournalRebuildFailure : undefined);
      },

      async deleteRecord(collectionId: string, recordId: string, report?: ReportJournalFailures) {
        await journalWrite<{ deleted: true }>(collectionId, cmsApiPaths.record(collectionId, recordId), { method: "DELETE" }, report);
      },

      importRecords(collectionId: string, rows: Array<Record<string, CmsRecordValue>>, options?: ImportRecordsOptions) {
        const body: ImportRecordsBody = { rows, ...options };
        return cmsRequest<CmsRecord[]>(cmsApiPaths.import(collectionId), jsonInit(body));
      },

      importUpdates(collectionId: string, matchField: string, rows: Array<Record<string, CmsRecordValue>>) {
        const body: ImportRecordsBody = { rows, match: matchField };
        return cmsRequest<ImportUpdateResult>(cmsApiPaths.import(collectionId), jsonInit(body));
      },

      publishQueued(collectionId?: string, reviewed?: PublishBody["reviewed"], target?: PublishTarget, version?: string, scope?: PublishScope) {
        const body: PublishBody = { collectionId, reviewed, target, version, ...(scope === "preview" ? { preview: true } : { scope }) };
        return cmsRequest<{ published: number; revision?: string; journalRebuildFailures?: JournalRebuildFailure[] }>(cmsApiPaths.publish(), jsonInit(body));
      },

      setPublishStatus(collectionId: string, recordIds: string[], status: Exclude<PublishStatus, "published">, report?: ReportJournalFailures) {
        const body: SetPublishStatusBody = { recordIds, publishStatus: status };
        return journalWrite<CmsRecord[]>(collectionId, cmsApiPaths.status(collectionId), jsonInit(body), status === "not_published" ? report : undefined);
      }
    },

    storage: {
      async uploadAsset(collectionId: string, fieldKey: string, file: File): Promise<AssetUploadResult> {
        if (file.size === 0) {
          throw new CmsError("validation", `“${file.name}” is empty. Choose another file.`);
        }
        if (file.size > MAX_DIRECT_ASSET_UPLOAD_BYTES) {
          throw new CmsError("validation", `${file.name} exceeds the 100 MiB upload limit.`);
        }

        const path = cmsApiPaths.asset(collectionId, fieldKey);
        const metadata = {
          fileName: file.name,
          contentType: file.type || "application/octet-stream",
          size: file.size
        };
        const prepare: PrepareAssetUploadBody = { ...metadata, mode: "prepare" };
        const target = await cmsRequest<PreparedAssetUpload>(path, jsonInit(prepare));
        if (target.mode === "direct") return putAsset(target, file);

        const body: UploadAssetBody = { ...metadata, data: await readFileAsBase64(file) };
        return cmsRequest<AssetUploadResult>(path, jsonInit(body));
      }
    },

    people: {
      listPeople() {
        return cmsRequest<SitePerson[]>(cmsApiPaths.people());
      },
      getPerson(personId: string) {
        return cmsRequest<SitePerson>(cmsApiPaths.person(personId));
      },
      async deletePerson(personId: string) {
        await cmsRequest<{ deleted: true }>(cmsApiPaths.person(personId), { method: "DELETE" });
      },
      reviewCustomerData(query: CustomerReviewQuery) {
        return cmsRequest<CustomerDataReview>(cmsApiPaths.reviewCustomerData(), jsonInit(query));
      },
      personAction(personId: string, action: SitePersonAction) {
        return cmsRequest<SitePersonActionResult>(cmsApiPaths.personAction(personId, action), { method: "POST" });
      },
      importPeople(people: SitePersonImport[]) {
        const body: ImportPeopleBody = { people };
        return cmsRequest<ImportPeopleResult>(cmsApiPaths.importPeople(), jsonInit(body));
      },
      invitePeople(ids: string[]) {
        const body: InvitePeopleBody = { ids };
        return cmsRequest<InvitePeopleResult>(cmsApiPaths.invitePeople(), jsonInit(body));
      }
    },

    publishing: {
      localRelease(command) {
        return cmsRequest<LocalReleaseStatus>(cmsApiPaths.localRelease(), command ? jsonInit(command) : undefined);
      },
      get() {
        return cmsRequest<SitePublishing>(cmsApiPaths.publishing());
      },
      addDomain(name, target) {
        return cmsRequest<SitePublishing>(`${publishingPath(target)}/domains`, jsonInit({ name }));
      },
      domainAction(name, action, target) {
        return cmsRequest<SitePublishing>(`${publishingPath(target)}/domains/${encodeURIComponent(name)}/${action}`, { method: "POST" });
      },
      removeDomain(name, target) {
        return cmsRequest<SitePublishing>(`${publishingPath(target)}/domains/${encodeURIComponent(name)}`, { method: "DELETE" });
      },
      reconcileAddress(name: string) {
        return cmsRequest<SitePublishing>(`${cmsApiPaths.domain(name)}/reconcile`, { method: "POST" });
      },
      prepareDeploy(target, revision, version) {
        const params = new URLSearchParams({ target, ...(revision ? { revision } : {}), ...(version ? { version } : {}) });
        return cmsRequest<Pick<SiteDeployTrigger, "triggeredAt" | "revision">>(`${cmsApiPaths.deploy()}?${params}`, { cache: "no-store" });
      },
      branches(target) {
        return cmsRequest<string[]>(`${publishingPath(target)}/branches`);
      },
      setBranch(target, branch, version) {
        return cmsRequest<SitePublishing>(`${publishingPath(target)}/branches`, jsonInit({ branch, version }));
      },
      deploy(revision, target, version) {
        return cmsRequest<SiteDeployTrigger>(cmsApiPaths.deploy(), revision || target ? jsonInit({ revision, target, version }) : { method: "POST" });
      },
      deployStatus(query: SiteDeployStatusQuery) {
        const params = new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
        return cmsRequest<SiteDeployStatus>(`${cmsApiPaths.deployStatus()}${params.size ? `?${params}` : ""}`);
      }
    }
  };
}
