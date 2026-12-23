import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useCmsBackend } from "../cms/backend-context";
import { describeCmsError, describeUploadError } from "../cms/errors";
import type {
  AssetField,
  CmsCollectionSummary,
  CmsRecord,
  CmsRecordValue,
  FileField,
  ImageField,
  ImageGalleryField,
  ImageValue,
  LinkField,
  PublishStatus,
  VideoField
} from "../cms/types";
import { isCmsError, parseImageGallery, parseImageValue, parseLinkValue, replaceGalleryItem, serializeFileValue, serializeImageGallery, serializeImageValue, serializeLinkValue, serializeVideoValue } from "../cms/types";
import { rememberAssetMeta, useToast } from "../components/atoms";
import { assertShowableImage, getImageDimensions } from "../lib/image-dimensions";
import { mergeRecordResponse } from "../lib/merge-record-response";
import { isUnsaved, valuesToCreate } from "../lib/unsaved-record";
import { useReportSaving } from "../workspace/navigation";

type UseSettingsRecordOptions = {
  collection: CmsCollectionSummary;
  /** Mirrors `isDirty` up to the workspace so its navigation guard can see it. */
  onDirtyChange: (dirty: boolean) => void;
  /** Called after any successful save so the workspace can refresh summaries. */
  onSaved: () => void;
};

type RecordRequest = {
  collectionId: string;
  recordId: string;
  generation: number;
};

type UploadRequest = RecordRequest & { fieldKey: string };

function areValuesEqual(a: Record<string, CmsRecordValue>, b: Record<string, CmsRecordValue>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);

  for (const key of keys) {
    if ((a[key] ?? null) !== (b[key] ?? null)) {
      return false;
    }
  }

  return true;
}

const isSingletonTaken = (error: { details?: unknown }) =>
  Boolean(error.details && typeof error.details === "object" && "singleton" in error.details);

/**
 * Draft/saved state for ONE record edited outside the table workflow (the
 * settings views). The caller decides which record to show and hands it in via
 * `load`; the hook owns dirty tracking, saving with optimistic concurrency,
 * discard/reload, and uploads for the FieldControl media fields. Failures are
 * surfaced as error toasts.
 */
export function useSettingsRecord({ collection, onDirtyChange, onSaved }: UseSettingsRecordOptions) {
  const { data, storage } = useCmsBackend();
  const toast = useToast();
  const [draft, setDraft] = useState<CmsRecord | null>(null);
  const [lastSaved, setLastSaved] = useState<CmsRecord | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  useReportSaving(isSaving);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  /** The last save lost an optimistic-concurrency race; `discard` recovers. */
  const [hasConflict, setHasConflict] = useState(false);
  // Every explicit load starts a new editing session, including A → B → A.
  // IDs alone cannot distinguish an old response from that new session.
  const selection = useRef({ collectionId: collection.id, recordId: null as string | null, generation: 0 });
  const mounted = useRef(true);
  const saveRequest = useRef<RecordRequest | null>(null);
  const reloadRequest = useRef<RecordRequest | null>(null);
  const uploadRequests = useRef(new Map<string, UploadRequest>());
  const pendingUploads = useRef(new Set<string>());

  useLayoutEffect(() => {
    if (selection.current.collectionId !== collection.id) {
      selection.current = { collectionId: collection.id, recordId: null, generation: selection.current.generation + 1 };
      saveRequest.current = null;
      reloadRequest.current = null;
      uploadRequests.current.clear();
      pendingUploads.current.clear();
    }
  }, [collection.id]);

  useEffect(() => {
    mounted.current = true;
    const requests = uploadRequests.current;
    const pending = pendingUploads.current;
    return () => {
      mounted.current = false;
      selection.current.generation += 1;
      saveRequest.current = null;
      reloadRequest.current = null;
      requests.clear();
      pending.clear();
    };
  }, []);

  function isCurrent(request: RecordRequest): boolean {
    const current = selection.current;
    return mounted.current && request.collectionId === current.collectionId && request.recordId === current.recordId && request.generation === current.generation;
  }

  /**
   * The record on screen now has a stored ID. It's still the same editing
   * session, so a save or upload in flight carries on under the new ID.
   */
  function adopt(request: RecordRequest, record: CmsRecord) {
    request.recordId = record.id;
    selection.current.recordId = record.id;
    for (const upload of uploadRequests.current.values()) upload.recordId = record.id;
  }

  /** Stores a record that only existed on screen, keeping anything typed meanwhile. */
  async function create(request: RecordRequest, sent: CmsRecord): Promise<CmsRecord> {
    const created = await data.createRecord(collection.id, valuesToCreate(collection, sent));
    if (isCurrent(request)) {
      adopt(request, created);
      setDraft((current) => (current && isUnsaved(current) ? mergeRecordResponse(sent, current, created) : current));
      setLastSaved(created);
    }
    return created;
  }

  function beginUpload(fieldKey: string, recordId: string): UploadRequest {
    const request = { collectionId: collection.id, recordId, generation: selection.current.generation, fieldKey };
    uploadRequests.current.set(fieldKey, request);
    pendingUploads.current.add(fieldKey);
    setUploadingField(fieldKey);
    return request;
  }

  function isCurrentUpload(request: UploadRequest): boolean {
    return isCurrent(request) && uploadRequests.current.get(request.fieldKey) === request;
  }

  function finishUpload(request: UploadRequest) {
    if (!isCurrentUpload(request)) return;
    // Keep the latest request token until another upload/load replaces it:
    // React may evaluate its queued draft updater after this finally block.
    pendingUploads.current.delete(request.fieldKey);
    setUploadingField(Array.from(pendingUploads.current).at(-1) ?? null);
  }

  const onDirtyChangeRef = useRef(onDirtyChange);
  const onSavedRef = useRef(onSaved);
  useEffect(() => {
    onDirtyChangeRef.current = onDirtyChange;
    onSavedRef.current = onSaved;
  });

  const reportError = useCallback(
    (error: unknown, title = "Something went wrong", describe = describeCmsError) => {
      // Base UI's toast `add` flushes synchronously; defer it so it never runs
      // inside a React render/effect phase.
      const description = describe(error);
      // Failures stay until dismissed: tinted, like every error toast.
      window.setTimeout(() => toast.push({ tone: "error", emphasis: "tinted", title, description }), 0);
    },
    [toast]
  );

  const isDirty = useMemo(() => {
    if (!draft || !lastSaved || draft.id !== lastSaved.id) {
      return false;
    }

    return draft.publishStatus !== lastSaved.publishStatus || !areValuesEqual(draft.values, lastSaved.values);
  }, [draft, lastSaved]);

  useEffect(() => {
    onDirtyChangeRef.current(isDirty);
  }, [isDirty]);

  // Unmounting drops the draft, so the workspace must not keep guarding it.
  useEffect(() => () => onDirtyChangeRef.current(false), []);

  useEffect(() => {
    if (!isDirty && uploadingField === null) {
      return;
    }

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty, uploadingField]);

  /** Replaces both the draft and the saved snapshot (fresh load, create, or reload). */
  const load = useCallback((record: CmsRecord | null) => {
    if (!mounted.current) return;
    selection.current = { ...selection.current, recordId: record?.id ?? null, generation: selection.current.generation + 1 };
    saveRequest.current = null;
    reloadRequest.current = null;
    uploadRequests.current.clear();
    pendingUploads.current.clear();
    setDraft(record);
    setLastSaved(record);
    setHasConflict(false);
    setIsSaving(false);
    setUploadingField(null);
  }, []);

  function updateValue(fieldKey: string, value: CmsRecordValue) {
    setDraft((current) => (current ? { ...current, values: { ...current.values, [fieldKey]: value } } : current));
  }

  /**
   * Saves the draft — optionally with a status (Queue to publish, Move to
   * draft, Unpublish) and optionally with replacement values (Revert to
   * live) — and resolves to the saved record, or null on failure/replaced
   * editing session. A plain Save never changes the status.
   */
  async function save(nextStatus?: Exclude<PublishStatus, "published">, valuesOverride?: Record<string, CmsRecordValue>): Promise<CmsRecord | null> {
    if (!draft || saveRequest.current || selection.current.collectionId !== collection.id || selection.current.recordId !== draft.id) {
      return null;
    }

    const request = { collectionId: collection.id, recordId: draft.id, generation: selection.current.generation };
    saveRequest.current = request;
    setIsSaving(true);
    setHasConflict(false);
    const recordToSave: CmsRecord = { ...draft, ...(nextStatus ? { publishStatus: nextStatus } : {}), ...(valuesOverride ? { values: valuesOverride } : {}) };
    // The response is merged against what was sent, so edits typed meanwhile survive.
    const sent = valuesOverride ? recordToSave : draft;

    try {
      const created = isUnsaved(draft) ? await create(request, draft) : null;
      const saved = created && !nextStatus ? created : await data.saveRecord(
        collection.id,
        created && nextStatus ? { ...created, publishStatus: nextStatus } : recordToSave,
        { expectedModifiedAt: (created ?? lastSaved)?.modifiedAt }
      );

      if (isCurrent(request)) {
        setDraft((current) => isCurrent(request) && current?.id === saved.id ? mergeRecordResponse(created ?? sent, current, saved, { preserveConcurrentStatus: !nextStatus }) : current);
        setLastSaved((current) => isCurrent(request) && current?.id === saved.id ? saved : current);
      }
      // The write still succeeded if the editor moved elsewhere. Summaries
      // may refresh, but that response must never become another page's baseline.
      if (mounted.current) onSavedRef.current();
      return isCurrent(request) ? saved : null;
    } catch (error) {
      if (isCurrent(request)) {
        // A conflict is the header's toast, with Reload latest (SettingsHeader → RecordEditor.IssueToasts).
        // Someone else saving the first settings is the same race.
        if (isCmsError(error) && (error.code === "conflict" || (isUnsaved(draft) && isSingletonTaken(error)))) setHasConflict(true);
        else reportError(error, "Changes not saved");
      }
      return null;
    } finally {
      if (saveRequest.current === request) {
        saveRequest.current = null;
        if (isCurrent(request)) setIsSaving(false);
      }
    }
  }

  /**
   * Restores the live snapshot into every field and saves it as a draft; the
   * API resolves "draft + values equal to the snapshot" to published.
   */
  async function revertToLive(): Promise<CmsRecord | null> {
    const live = draft?.liveValues;
    if (!draft || !live) return null;
    const values: Record<string, CmsRecordValue> = {};
    for (const key of new Set([...Object.keys(draft.values), ...Object.keys(live)])) values[key] = live[key] ?? null;
    setDraft((current) => (current && current.id === draft.id ? { ...current, values } : current));
    return save("draft", values);
  }

  /** Drops local edits and re-reads the stored record — also the recovery path after a `conflict`. */
  async function discard() {
    if (!draft || selection.current.collectionId !== collection.id || selection.current.recordId !== draft.id) {
      return;
    }

    const request = { collectionId: collection.id, recordId: draft.id, generation: selection.current.generation };
    reloadRequest.current = request;
    try {
      const record = isUnsaved(draft)
        ? (await data.listRecords(collection.id, { limit: 1 })).records[0] ?? lastSaved
        : await data.getRecord(collection.id, draft.id);
      if (!record || !isCurrent(request) || reloadRequest.current !== request) return;
      if (record.id !== draft.id) {
        adopt(request, record);
        setDraft((current) => (current && isUnsaved(current) ? mergeRecordResponse(draft, current, record) : current));
        setLastSaved(record);
        setHasConflict(false);
        return;
      }
      // Discard the edits present at request time while retaining any text
      // entered during the reload. Replacing both states with load(record)
      // would silently erase that newer work.
      setDraft((current) => isCurrent(request) && reloadRequest.current === request && current?.id === record.id ? mergeRecordResponse(draft, current, record) : current);
      setLastSaved((current) => isCurrent(request) && reloadRequest.current === request && current?.id === record.id ? record : current);
      setHasConflict(false);
    } catch (error) {
      if (isCurrent(request) && reloadRequest.current === request) reportError(error, "Unable to reload");
    }
  }

  async function uploadAsset(field: AssetField | ImageField | VideoField | FileField | LinkField, file: File) {
    if (!draft || selection.current.collectionId !== collection.id || selection.current.recordId !== draft.id) {
      return;
    }

    const request = beginUpload(field.key, draft.id);

    try {
      if (field.type === "image") await assertShowableImage(file);
      const [result, dimensions] = await Promise.all([
        storage.uploadAsset(collection.id, field.key, file),
        field.type === "image" ? getImageDimensions(file) : Promise.resolve(null)
      ]);
      rememberAssetMeta(result.url, { fileName: result.fileName, size: result.size });
      const typed = { src: result.url, fileName: result.fileName, size: result.size, ...(file.type ? { contentType: file.type } : {}) };

      setDraft((current) => {
        if (!isCurrentUpload(request) || !current || current.id !== request.recordId) {
          return current;
        }

        let nextValue: CmsRecordValue = result.url;
        if (field.type === "image") {
          nextValue = serializeImageValue({
            src: result.url,
            fileName: result.fileName,
            size: result.size,
            ...(dimensions ? { width: dimensions.width, height: dimensions.height } : {}),
            alt: parseImageValue(current.values[field.key])?.alt
          });
        } else if (field.type === "video") {
          nextValue = serializeVideoValue(typed);
        } else if (field.type === "file") {
          nextValue = serializeFileValue(typed);
        } else if (field.type === "link") {
          nextValue = serializeLinkValue({ type: "file", href: result.url, target: parseLinkValue(current.values[field.key])?.target ?? "_self", fileName: result.fileName, size: result.size, contentType: file.type });
        }

        return { ...current, values: { ...current.values, [field.key]: nextValue } };
      });
    } catch (error) {
      if (isCurrentUpload(request)) reportError(error, "Upload failed", describeUploadError);
    } finally {
      finishUpload(request);
    }
  }

  async function uploadImage(field: ImageGalleryField, file: File): Promise<ImageValue> {
    await assertShowableImage(file);
    const [result, dimensions] = await Promise.all([storage.uploadAsset(collection.id, field.key, file), getImageDimensions(file)]);
    rememberAssetMeta(result.url, { fileName: result.fileName, size: result.size });
    return {
      src: result.url,
      fileName: result.fileName,
      size: result.size,
      ...(dimensions ? { width: dimensions.width, height: dimensions.height } : {})
    };
  }

  /** Appends uploaded images to a gallery (respecting `maxItems`); failures keep the rest. */
  async function uploadGallery(field: ImageGalleryField, files: File[]) {
    if (!draft || files.length === 0 || selection.current.collectionId !== collection.id || selection.current.recordId !== draft.id) {
      return;
    }

    const request = beginUpload(field.key, draft.id);
    const current = parseImageGallery(draft.values[field.key]).length;
    const slots = field.maxItems === undefined ? files.length : Math.max(0, field.maxItems - current);

    try {
      const outcomes = await Promise.allSettled(files.slice(0, slots).map((file) => uploadImage(field, file)));
      const added = outcomes.flatMap((outcome) => (outcome.status === "fulfilled" ? [outcome.value] : []));

      setDraft((record) =>
        isCurrentUpload(request) && record && record.id === request.recordId
          ? {
              ...record,
              values: { ...record.values, [field.key]: serializeImageGallery([...parseImageGallery(record.values[field.key]), ...added]) }
            }
          : record
      );

      if (isCurrentUpload(request) && added.length < files.length) {
        reportError(new Error(`Unable to add ${files.length - added.length} of ${files.length} files.`), "Upload failed");
      }
    } finally {
      finishUpload(request);
    }
  }

  /** Replaces one gallery item in place, keeping its alt text. */
  async function uploadGalleryItem(field: ImageGalleryField, index: number, file: File) {
    if (!draft || selection.current.collectionId !== collection.id || selection.current.recordId !== draft.id) {
      return;
    }

    // The gallery may change while the file uploads, so find the image again by its file.
    const original = parseImageGallery(draft.values[field.key])[index];
    if (!original) {
      return;
    }
    const request = beginUpload(field.key, draft.id);

    try {
      const image = await uploadImage(field, file);
      setDraft((record) => {
        if (!isCurrentUpload(request) || !record || record.id !== request.recordId) {
          return record;
        }

        const next = replaceGalleryItem(parseImageGallery(record.values[field.key]), { index, src: original.src }, image);
        return next ? { ...record, values: { ...record.values, [field.key]: serializeImageGallery(next) } } : record;
      });
    } catch (error) {
      if (isCurrentUpload(request)) reportError(error, "Upload failed", describeUploadError);
    } finally {
      finishUpload(request);
    }
  }

  return {
    onRestored(record: CmsRecord) {
      if (selection.current.recordId !== record.id) return;
      load(record);
      onSavedRef.current();
    },
    discard,
    draft,
    hasConflict,
    isDirty,
    isSaving,
    lastSaved,
    load,
    reportError,
    revertToLive,
    save,
    updateValue,
    uploadAsset,
    uploadGallery,
    uploadGalleryItem,
    uploadingField
  };
}
