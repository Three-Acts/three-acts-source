import { describeCmsError } from "../cms/errors";
import type {
  AssetField,
  CmsCollectionSummary,
  CmsDataAdapter,
  CmsRecord,
  CmsRecordValue,
  CmsStorageAdapter,
  FileField,
  ImageField,
  ImageGalleryField,
  ImageValue,
  LinkField,
  PublishStatus,
  VideoField
} from "../cms/types";
import {
  isCmsError,
  isReadOnlyField,
  parseImageGallery,
  parseImageValue,
  parseLinkValue,
  replaceGalleryItem,
  serializeFileValue,
  serializeImageGallery,
  serializeImageValue,
  serializeLinkValue,
  serializeVideoValue
} from "../cms/types";
import { rememberAssetMeta } from "../components/atoms/asset-meta";
import { assertShowableImage, getImageDimensions } from "../lib/image-dimensions";
import { mergeRecordResponse } from "../lib/merge-record-response";
import { canCreate, createDefaultsFor, hasPublishWorkflow, isEditable } from "../lib/records";
import { invalidateReferenceLabels } from "../hooks/use-reference-labels";
import { invalidateReferenceUses, isReferencedCollection, loadReferenceUses, recordReferenceUses, referencedValueFields, referenceUsesOf, reloadReferenceUses } from "../lib/reference-uses";
import type { ReferenceUse } from "@three-acts/authoring/cms";
import { createAutosaveQueue, idleAutosave, type AutosaveQueue, type SaveOutcome } from "./autosave-queue";
import { editorGeneration, isEditorLocked } from "../auth/editor-lock";
import { linkedSlugUpdate } from "./slug";
import { inboxRefused, removeInbox } from "./collections";
import type { Store } from "./store";
import {
  initialSessionState,
  type StatusIssue,
  NO_FIELD_ERRORS,
  selectDraftRecord,
  selectIsDirty,
  selectLastSavedRecord,
  type RecordSessionState,
  type WorkspaceNotice,
  type WorkspaceSelectors,
  type WorkspaceState,
  areValuesEqual,
  changedFields,
  comparableValue,
  fieldDiffersFromLive,
  fieldValueKeys
} from "./state";

export type UploadableField = AssetField | ImageField | VideoField | FileField | LinkField;

/** What every workspace unit receives: the store plus the backend it talks to. */
export type WorkspaceDeps = {
  store: Store<WorkspaceState>;
  data: CmsDataAdapter;
  storage: CmsStorageAdapter;
  selectors: WorkspaceSelectors;
  setError: (message: string | null) => void;
  setNotice: (message: WorkspaceNotice | null) => void;
  refreshCollections: () => Promise<void>;
};

export type EditorFocusIntent = "title" | "heading" | { field: string };

export type RecordSessionActions = {
  /** Opens a record (or closes with null) without any dirty guard — callers guard. */
  select: (recordId: string | null, field?: string) => void;
  /** Opens a payment that has no order yet, in place of any record. Unguarded, like `select`, which also closes it. */
  openPayment: (paymentId: string) => void;
  /**
   * On start: removes the New record a reload or a closed tab left behind in
   * this browser, if it is still exactly as created (never edited, never live).
   */
  discardAbandonedNew: () => Promise<void>;
  /** Re-reads who points at the open record's saved values (loading the index when unknown). */
  syncReferenceUses: () => void;
  /**
   * Loads the selected record when it is not already in memory. Waits for any
   * save of that record still in flight first, so a reopen never installs a
   * version older than one being saved. Returns a cancel function.
   */
  load: (collectionId: string, recordId: string) => () => void;
  /** Tries a failed record load again. */
  retryLoad: () => void;
  /** Resolves once every upload into the open record has settled (applied or reported). */
  settleUploads: () => Promise<void>;
  /** Final flush, then stops the save queue's timers (the workspace is going away). */
  shutdown: () => Promise<void>;
  updateValue: (fieldKey: string, value: CmsRecordValue) => void;
  /** Save now (Save button, ⌘S). Serialised with autosave. */
  save: () => Promise<boolean>;
  /** Saves any pending edits (navigation, blur, visibility, unmount). True when nothing is left unsaved. */
  flush: () => Promise<boolean>;
  /** Retries after a failed save. */
  retry: () => Promise<boolean>;
  /** Copies the current unsaved draft into a fresh unpublished record after the original was deleted elsewhere. */
  saveAsNew: () => Promise<boolean>;
  /** Saves pending edits, then changes the status; a refusal becomes `statusIssue`, never a save failure. */
  changeStatus: (status: Exclude<PublishStatus, "published">) => Promise<boolean>;
  dismissStatusIssue: () => void;
  /** Shows a bulk status refusal on the target record after its editor loads. */
  setPendingStatusIssue: (recordId: string, issue: StatusIssue) => void;
  /** Where the editor should put focus when it mounts (set by create/duplicate/open). Peek, then consume once applied (StrictMode re-runs effects). */
  peekFocusIntent: () => EditorFocusIntent | null;
  consumeFocusIntent: () => void;
  /** The table row to focus when the table comes back (the record just left, or its neighbour after a delete). */
  peekReturnFocus: () => string | null;
  consumeReturnFocus: () => void;
  setReturnFocus: (recordId: string | null) => void;
  /** Restores the live snapshot into the working values and saves, so the status returns to published. */
  revertToLive: () => Promise<boolean>;
  /** Puts one field back to its live value and saves; every other field keeps its draft. Null when it already matches. */
  resetField: (fieldKey: string) => FieldReset | null;
  /** Accept a version restored by the server, including any computed fields and status change. */
  onRestored: (record: CmsRecord) => void;
  /** Re-fetches the record (the recovery path from a conflict) and resumes autosave. */
  reload: () => Promise<void>;
  discard: () => void;
  create: () => Promise<void>;
  duplicate: () => Promise<void>;
  uploadAsset: (field: UploadableField, file: File) => Promise<void>;
  uploadGallery: (field: ImageGalleryField, files: File[]) => Promise<void>;
  uploadGalleryItem: (field: ImageGalleryField, index: number, file: File) => Promise<void>;
  /**
   * An upload a control applies itself (inside a list or group): busy, waited
   * for and reported like the others. `work` resolves false if it couldn't add the file.
   */
  trackUpload: (fieldKey: string, fileLabel: string, work: () => Promise<boolean>) => Promise<void>;
  /** Clears the session after its record was deleted or its collection changed. */
  reset: () => void;
};

/**
 * Async integrity lives here and only here. Every late response checks the
 * view it was started for before touching state.
 */
export type RecordSessionMeta = {
  /** Bumped on every record/collection switch so late responses can tell they are stale. */
  generation: () => number;
  isCurrentCollection: (collectionId: string) => boolean;
  isCurrentRecord: (collectionId: string, recordId: string) => boolean;
  /** Whether the open collection autosaves (editable + publish workflow). */
  autosaves: () => boolean;
};

export type RecordSession = { actions: RecordSessionActions; meta: RecordSessionMeta };

/** A field that was just put back to its live value. */
export type FieldReset = {
  /** Fields of the item that still differ from the live site. */
  otherChanges: number;
  /** Brings the draft value back, and the item's place in the queue if the reset took it out. Does nothing once the record is closed. */
  undo: () => void;
};

/** One opened record: a session is identified by its record and the view generation that opened it. */
type Target = { collectionId: string; recordId: string; generation: number };
const recordKey = (target: { collectionId: string; recordId: string }) => `${target.collectionId}/${target.recordId}`;

/** Editable records in publish-workflow collections autosave: a save there can never change the live site. */
export function autosavesCollection(collection: CmsCollectionSummary | undefined): boolean {
  return Boolean(collection && isEditable(collection) && hasPublishWorkflow(collection));
}

/**
 * The field a validation error is about: the API's `details.field`, or — when
 * a transport drops `details` — the field whose label starts the message
 * ("Published at is required.").
 */
export function fieldOfError(collection: CmsCollectionSummary, error: unknown): string | null {
  return fieldsOfError(collection, error)[0]?.field ?? null;
}

const withPeriod = (text: string) => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

function fieldByLabelPrefix(collection: CmsCollectionSummary, text: string) {
  return collection.fields.filter((field) => text.startsWith(`${field.label} `)).sort((a, b) => b.label.length - a.label.length)[0];
}

/**
 * Every field a validation error is about, each with its own message:
 * `details.fields` (several problems), `details.field` (one), or — when a
 * transport drops `details` — parsed from the message ("2 fields need
 * attention: Cover image is required; Published at is required.").
 */
const UNTOUCHED_NEW_KEY = "three-acts:cms-untouched-new:v1";

type RememberedNew = { collectionId: string; recordId: string; modifiedAt: string };

/** Browser session storage survives a reload but is not shared with sibling tabs. */
function rememberUntouchedNew(key: string, next: { collectionId: string; recordId: string; modifiedAt?: string } | null) {
  try {
    if (next?.modifiedAt) globalThis.sessionStorage?.setItem(key, JSON.stringify(next));
    else if (!next) globalThis.sessionStorage?.removeItem(key);
  } catch {
    // ignore
  }
}

function forgetUntouchedNew(key: string, recordId: string) {
  try {
    if (readUntouchedNew(key)?.recordId === recordId) globalThis.sessionStorage?.removeItem(key);
  } catch {
    // ignore
  }
}

function readUntouchedNew(key: string): RememberedNew | null {
  try {
    const raw = globalThis.sessionStorage?.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as Partial<RememberedNew>) : null;
    return parsed && typeof parsed.collectionId === "string" && typeof parsed.recordId === "string" && typeof parsed.modifiedAt === "string"
      ? { collectionId: parsed.collectionId, recordId: parsed.recordId, modifiedAt: parsed.modifiedAt }
      : null;
  } catch {
    return null;
  }
}

type NewRecordClaim = { acquired: boolean; release: () => void; done: Promise<void> };
const hasBrowserLocks = () => typeof navigator !== "undefined" && Boolean(navigator.locks);

/**
 * Keep a shared Web Lock for every open record and an exclusive one for
 * cleanup. sessionStorage is tab-scoped, but browsers may clone it when a tab
 * is duplicated; the lock prevents cleanup from deleting a record still open
 * in another tab. Browsers without Web Locks skip startup deletion safely.
 */
async function claimRecord(lockName: string, mode: "shared" | "exclusive", ifAvailable: boolean): Promise<NewRecordClaim> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks) return { acquired: false, release: () => undefined, done: Promise.resolve() };

  let resolveHeld!: () => void;
  let resolveClaim!: (claim: Omit<NewRecordClaim, "done">) => void;
  const held = new Promise<void>((resolve) => { resolveHeld = resolve; });
  const claim = new Promise<Omit<NewRecordClaim, "done">>((resolve) => { resolveClaim = resolve; });
  const done = locks.request(lockName, { mode, ifAvailable }, async (lock) => {
    if (!lock) {
      resolveClaim({ acquired: false, release: () => undefined });
      return;
    }
    resolveClaim({ acquired: true, release: resolveHeld });
    await held;
  }).then(() => undefined).catch(() => { resolveClaim({ acquired: false, release: () => undefined }); });
  return { ...(await claim), done };
}

export function fieldsOfError(collection: CmsCollectionSummary, error: unknown): Array<{ field: string; message: string }> {
  if (!isCmsError(error) || error.code !== "validation") return [];
  const known = (key: unknown): key is string => typeof key === "string" && collection.fields.some((field) => field.key === key);
  const details = error.details as { field?: unknown; fields?: unknown } | undefined;
  if (details && Array.isArray(details.fields)) {
    const listed = details.fields
      .filter((item): item is { field: string; message?: unknown } => Boolean(item) && known((item as { field?: unknown }).field))
      .map((item) => ({ field: item.field, message: withPeriod(typeof item.message === "string" && item.message ? item.message : error.message) }));
    if (listed.length) return listed;
  }
  if (details && known(details.field)) return [{ field: details.field, message: withPeriod(error.message) }];
  const summary = /^\d+ fields? needs? attention:\s*(.+)$/i.exec(error.message.trim());
  const parts = summary ? summary[1].replace(/\.$/, "").split(/;\s*/) : [error.message];
  return parts.flatMap((part) => {
    const field = fieldByLabelPrefix(collection, part.trim());
    return field ? [{ field: field.key, message: withPeriod(part) }] : [];
  });
}

const interruptedSave = "Your session ended before this draft was saved. Try saving again to keep your changes.";

function outcomeOf(error: unknown): SaveOutcome {
  if (isCmsError(error) && error.code === "conflict") return "conflict";
  if (isCmsError(error) && error.code === "validation") return "invalid";
  return "failed";
}

/** Whether publishing the item would change the live site. */
const hasChanges = (collection: CmsCollectionSummary, record: CmsRecord) =>
  collection.fields.some((field) => !isReadOnlyField(field) && fieldDiffersFromLive(record, field));

export function createRecordSession(deps: WorkspaceDeps, list: { replaceRecord: (collectionId: string, record: CmsRecord) => void; setRecords: (collectionId: string, records: CmsRecord[]) => void }, workspaceSlug?: string): RecordSession {
  const { store, data, storage, selectors, setError, refreshCollections } = deps;
  // Draft markers survive reloads and Web Locks can outlive one editor. Always tag both with the workspace.
  const namespace = workspaceSlug && workspaceSlug !== "default" ? `:${workspaceSlug}` : "";
  const untouchedNewKey = `${UNTOUCHED_NEW_KEY}${namespace}`;
  function claimWorkspaceRecord(recordId: string, mode: "shared" | "exclusive", ifAvailable: boolean) {
    return claimRecord(`three-acts:cms:record${namespace}:${recordId}`, mode, ifAvailable);
  }

  let viewGeneration = 0;
  let editGeneration = editorGeneration();
  let createInFlight = false;
  let savesInFlight = 0;
  let queue: { key: string; instance: AutosaveQueue } | null = null;
  /** In-flight saves per record ("collection/record"), so a reopen can wait for them. */
  const pendingSaves = new Map<string, Set<Promise<unknown>>>();
  /** Completed saves per record; a read that overlaps one is re-done. */
  const completedSaves = new Map<string, number>();
  /** A record made by New and not touched since: removed when the editor leaves it (no "Untitled" pile-up). */
  let untouchedNew: { collectionId: string; recordId: string; modifiedAt: string } | null = null;
  let releaseRecordClaim: (() => void) | null = null;
  let recordClaimDone: Promise<void> | null = null;
  let claimedRecordId: string | null = null;
  const pendingStatusIssues = new Map<string, StatusIssue>();
  /**
   * The resets made on the open item since anything else changed it, and
   * whether they took it out of the queue. An edit, a chosen status or a fresh
   * copy ends the run: only a reset takes an item out of the queue, and only
   * undoing that same run puts it back.
   */
  let resetRun: { leftQueue: boolean } | null = null;
  /**
   * The untouched New record is also remembered in this browser, so one left
   * by a reload or a closed tab (no Back, no switch) is removed on the next
   * start — if it is still exactly as created.
   */
  function setUntouchedNew(next: { collectionId: string; recordId: string; modifiedAt?: string } | null): void | Promise<void> {
    const had = untouchedNew !== null;
    if (!next) {
      untouchedNew = null;
      if (had) rememberUntouchedNew(untouchedNewKey, null);
      return;
    }
    return claimWorkspaceRecord(next.recordId, "shared", true).then((claim) => {
      if (claim.acquired) {
        releaseRecordClaim?.();
        releaseRecordClaim = claim.release;
        recordClaimDone = claim.done;
        claimedRecordId = next.recordId;
      }
      untouchedNew = { collectionId: next.collectionId, recordId: next.recordId, modifiedAt: next.modifiedAt ?? "" };
      // Keep same-tab Back cleanup even in browsers without Web Locks. Startup
      // cleanup still refuses to delete without an exclusive ownership claim.
      rememberUntouchedNew(untouchedNewKey, next);
    });
  }
  /** Focus to place when the opened record's editor mounts. */
  let focusIntent: { generation: number; target: EditorFocusIntent } | null = null;
  /** Row to focus when the table returns. */
  let returnFocusId: string | null = null;
  /** Uploads in progress, each tied to the session (generation) that started it. */
  let nextUploadId = 0;
  const uploads = new Map<number, { target: Target; field: string; done: Promise<unknown> }>();

  const activeCollection = () => selectors.activeCollection(store.get());
  const setSession = (patch: Partial<RecordSessionState> | ((session: RecordSessionState) => Partial<RecordSessionState>)) =>
    store.set((state) => ({ ...state, session: { ...state.session, ...(typeof patch === "function" ? patch(state.session) : patch) } }));

  const meta: RecordSessionMeta = {
    generation: () => viewGeneration,
    isCurrentCollection: (collectionId) => store.get().collections.activeId === collectionId,
    isCurrentRecord: (collectionId, recordId) => {
      const state = store.get();
      return state.collections.activeId === collectionId && state.session.selectedId === recordId;
    },
    autosaves: () => autosavesCollection(activeCollection())
  };

  /** One queue per open record; replaced (and the old one disposed) on every switch. */
  function getQueue(): AutosaveQueue | null {
    const state = store.get();
    const collection = activeCollection();
    const recordId = state.session.selectedId;
    if (!collection || !recordId) return null;
    const target: Target = { collectionId: collection.id, recordId, generation: viewGeneration };
    const key = `${recordKey(target)}#${target.generation}`;
    if (queue?.key === key) return queue.instance;
    queue?.instance.dispose();
    const instance = createAutosaveQueue({
      auto: autosavesCollection(collection),
      isDirty: () => isCurrentTarget(target) && selectIsDirty(store.get()),
      save: () => persist({ expect: target }),
      onChange: (snapshot) => {
        if (queue?.instance !== instance) return;
        setSession((session) => {
          // The queue cleared its failure because nothing is left to save (the
          // failing edit was undone): the old message is no longer true.
          const settled = snapshot.failures === 0 && (snapshot.phase === "idle" || snapshot.phase === "scheduled");
          const stale = settled && (session.saveIssueKind === "invalid" || session.saveIssueKind === "failed" || session.saveIssueKind === "session") && !selectIsDirty(store.get());
          return stale ? { autosave: snapshot, saveIssue: null, saveIssueKind: null, fieldErrors: NO_FIELD_ERRORS } : { autosave: snapshot };
        });
      }
    });
    queue = { key, instance };
    return instance;
  }

  function currentTarget(): Target | null {
    const collection = activeCollection();
    const recordId = store.get().session.selectedId;
    return collection && recordId ? { collectionId: collection.id, recordId, generation: viewGeneration } : null;
  }

  /** Still the same opened session: same record and no switch since (a reopen is a new session). */
  function isCurrentTarget(target: Target) {
    return target.generation === viewGeneration && meta.isCurrentRecord(target.collectionId, target.recordId);
  }

  function trackSave(target: Target, promise: Promise<unknown>) {
    const key = recordKey(target);
    const set = pendingSaves.get(key) ?? new Set();
    set.add(promise);
    pendingSaves.set(key, set);
    // then(settle, settle), not finally(): the bookkeeping chain must not re-raise a failed save.
    const settle = () => {
      set.delete(promise);
      if (set.size === 0) pendingSaves.delete(key);
      completedSaves.set(key, (completedSaves.get(key) ?? 0) + 1);
    };
    promise.then(settle, settle);
  }

  async function settleSavesFor(key: string) {
    for (let set = pendingSaves.get(key); set && set.size > 0; set = pendingSaves.get(key)) {
      await Promise.allSettled([...set]);
    }
  }

  /**
   * Whether the saved slug of the open record is something other records
   * point at (an author's slug in articles). Such a slug never follows the
   * title on its own: the API refuses to move it, and a silent rename would
   * orphan them. Unknown (index not loaded) counts as in use once a slug is saved.
   */
  function slugInUse(collection: CmsCollectionSummary, saved: CmsRecord | null): boolean {
    const slugField = collection.fields.find((field) => field.type === "slug");
    if (!saved || !slugField || !referencedValueFields(collection.id).includes(slugField.key)) return false;
    const value = saved.values[slugField.key];
    const uses = referenceUsesOf(data, collection.id, slugField.key, value);
    return uses === null ? String(value ?? "") !== "" : uses.length > 0;
  }

  const sameUses = (a: ReferenceUse[] | null, b: ReferenceUse[] | null) =>
    a === b || (a !== null && b !== null && a.length === b.length && a.every((use, index) => use.id === b[index].id && use.title === b[index].title));

  /**
   * Whether the open record can be left without losing work. An autosaving
   * record flushes (a failed save keeps it open). An explicit-save record is
   * never saved behind the editor's back: with unsaved changes it stays open
   * and says why — the UI's navigation guard asks Discard / Cancel first, so
   * this is the safety net, not the normal path.
   */
  async function leaveOpenRecord(purpose: string): Promise<boolean> {
    if (await actions.flush()) return true;
    if (!meta.autosaves() && selectIsDirty(store.get())) setError(`Save or discard your changes before ${purpose}.`);
    return false;
  }

  /** Removes a record made by New and left untouched (never edited, never live). */
  async function discardUntouched(target: { collectionId: string; recordId: string; modifiedAt?: string }, releaseClaim?: () => void) {
    let claimRelease = releaseClaim;
    if (!claimRelease && hasBrowserLocks()) {
      if (claimedRecordId === target.recordId) {
        const released = recordClaimDone;
        releaseRecordClaim?.();
        releaseRecordClaim = null;
        recordClaimDone = null;
        claimedRecordId = null;
        await released;
      }
      const claim = await claimWorkspaceRecord(target.recordId, "exclusive", true);
      if (!claim.acquired) {
        forgetUntouchedNew(untouchedNewKey, target.recordId);
        if (untouchedNew?.recordId === target.recordId) untouchedNew = null;
        return;
      }
      claimRelease = claim.release;
    }
    try {
      const current = await data.getRecord(target.collectionId, target.recordId);
      const expectedModifiedAt = target.modifiedAt || readUntouchedNew(untouchedNewKey)?.modifiedAt;
      if (!expectedModifiedAt || current.modifiedAt !== expectedModifiedAt || current.liveValues) {
        forgetUntouchedNew(untouchedNewKey, target.recordId);
        return;
      }
      await data.deleteRecord(target.collectionId, target.recordId);
      forgetUntouchedNew(untouchedNewKey, target.recordId);
      invalidateReferenceLabels(target.collectionId);
      invalidateReferenceUses(target.collectionId);
      if (meta.isCurrentCollection(target.collectionId)) {
        const { records } = await data.listRecords(target.collectionId);
        list.setRecords(target.collectionId, records);
      }
      await refreshCollections();
    } catch {
      // Best effort: an untouched empty record left behind is harmless.
    } finally {
      if (untouchedNew?.recordId === target.recordId) untouchedNew = null;
      if (readUntouchedNew(untouchedNewKey)?.recordId === target.recordId) forgetUntouchedNew(untouchedNewKey, target.recordId);
      claimRelease?.();
      if (claimedRecordId === target.recordId) {
        releaseRecordClaim?.();
        releaseRecordClaim = null;
        recordClaimDone = null;
        claimedRecordId = null;
      }
    }
  }

  /** The upload field to show as busy for the open session (the latest upload it started). */
  function uploadingFieldFor(generation: number): string | null {
    let field: string | null = null;
    for (const upload of uploads.values()) if (upload.target.generation === generation) field = upload.field;
    return field;
  }

  /**
   * Runs one upload for the open session. Its busy flag belongs to that
   * session only, and its result is applied only while that record is open
   * (and loaded); otherwise the editor is told it was not added — never
   * silently dropped.
   */
  async function runUpload(fieldKey: string, fileLabel: string, work: (target: Target) => Promise<((current: CmsRecord) => Record<string, CmsRecordValue> | null) | null>) {
    const target = currentTarget();
    if (!target) return;
    const id = nextUploadId++;
    setUntouchedNew(null);
    let finish!: () => void;
    const done = new Promise<void>((resolve) => {
      finish = resolve;
    });
    uploads.set(id, { target, field: fieldKey, done });
    setSession({ uploadingField: fieldKey });
    setError(null);
    try {
      const apply = await work(target);
      if (!apply) return;
      const state = store.get();
      if (meta.isCurrentRecord(target.collectionId, target.recordId) && state.session.draft?.id === target.recordId) {
        let applied = false;
        setSession((session) => {
          if (!session.draft || session.draft.id !== target.recordId) return {};
          const values = apply(session.draft);
          if (!values) return {};
          applied = true;
          resetRun = null;
          return { draft: { ...session.draft, values } };
        });
        if (applied) getQueue()?.edit();
      } else {
        setError(`${fileLabel} finished uploading after you left that record, so it was not added. Open the record and upload it again.`);
      }
    } catch (error) {
      setError(describeCmsError(error));
    } finally {
      uploads.delete(id);
      finish();
      // Only this session's flag is touched; a newer session's upload keeps its own.
      if (target.generation === viewGeneration) setSession({ uploadingField: uploadingFieldFor(viewGeneration) });
    }
  }

  function disposeQueue() {
    queue?.instance.dispose();
    queue = null;
  }

  /**
   * The one PUT path. Sends the latest draft (optionally with a status), and
   * merges the response so edits typed while it was in flight survive.
   */
  async function persist(
    options: {
      status?: PublishStatus;
      values?: Record<string, CmsRecordValue>;
      expect?: Target;
      /** Report a non-conflict failure as a status issue (the content is already saved), not a save issue. */
      asStatusAction?: StatusIssue["action"];
    } = {}
  ): Promise<SaveOutcome> {
    const state = store.get();
    const collection = activeCollection();
    const draftRecord = selectDraftRecord(state);
    const lastSavedRecord = selectLastSavedRecord(state);
    if (!collection || !draftRecord) return "saved";
    // A queued save or status change never lands on a session opened since it was queued.
    if (options.expect && !isCurrentTarget(options.expect)) return "saved";
    if (isEditorLocked() || editGeneration !== editorGeneration()) {
      setSession({ saveIssue: interruptedSave, saveIssueKind: "session" });
      return "invalid"; // No automatic replay after authentication.
    }
    const target: Target = options.expect ?? { collectionId: collection.id, recordId: draftRecord.id, generation: viewGeneration };

    const collectionId = collection.id;
    // A plain save keeps an item's place in the queue. Only a reset that leaves
    // nothing to publish takes it out, and undoing that reset puts it back. Read
    // from the draft on every save, so a retry after a failure does the same.
    const run = options.status || !draftRecord.liveValues ? null : resetRun;
    const queued = draftRecord.publishStatus === "queued_to_publish";
    const leavesQueue = run !== null && queued && !hasChanges(collection, draftRecord);
    const rejoinsQueue = run !== null && run.leftQueue && !queued && hasChanges(collection, draftRecord);
    const status = leavesQueue ? "draft" : rejoinsQueue ? "queued_to_publish" : options.status;
    const recordToSave: CmsRecord = {
      ...draftRecord,
      ...(status ? { publishStatus: status } : {}),
      ...(options.values ? { values: options.values } : {})
    };
    savesInFlight += 1;
    store.set((current) => ({
      ...current,
      error: null,
      session: { ...current.session, ...(options.asStatusAction ? {} : { saveIssue: null, hasConflict: false, saveIssueKind: null, fieldErrors: NO_FIELD_ERRORS }), isSaving: true }
    }));

    try {
      const request = data.saveRecord(collectionId, recordToSave, {
        expectedModifiedAt: lastSavedRecord?.modifiedAt,
        onJournalRebuildFailure: (journalRebuildFailures) => deps.setNotice({ journalRebuildFailures })
      });
      trackSave(target, request);
      const savedRecord = await request;
      if (leavesQueue) run.leftQueue = true;
      // Only a change to a title or value field can change a reference label elsewhere.
      invalidateReferenceLabels(collectionId, lastSavedRecord ? { before: lastSavedRecord.values, after: savedRecord.values } : undefined);
      // A changed reference (an article's author) moves who points where.
      if (!lastSavedRecord || collection.fields.some((field) => "reference" in field && field.reference && (lastSavedRecord.values[field.key] ?? null) !== (savedRecord.values[field.key] ?? null))) {
        invalidateReferenceUses(collectionId);
      }

      // Merged only into the session that sent it: after a switch (even back to
      // the same record) the reopened session reads its own, newer copy.
      if (isCurrentTarget(target) && savedRecord.id === target.recordId) {
        setSession((session) => ({
          draft: session.draft?.id === savedRecord.id ? mergeRecordResponse(options.values ? recordToSave : draftRecord, session.draft, savedRecord, { preserveConcurrentStatus: !status }) : session.draft,
          lastSaved: session.lastSaved?.id === savedRecord.id ? savedRecord : session.lastSaved,
          // A status change that went through settles any earlier refusal.
          ...(options.asStatusAction ? { statusIssue: null } : {})
        }));
      }
      if (meta.isCurrentCollection(collectionId)) list.replaceRecord(collectionId, savedRecord);

      // A plain field-value save never moves a record in or out of
      // "queued_to_publish", so only a status-changing save needs to refresh
      // the summaries the Publish button and sidebar counts read from.
      if (status) await refreshCollections();
      return "saved";
    } catch (error) {
      if (rejoinsQueue && isCmsError(error) && (error.code === "validation" || error.code === "forbidden")) {
        // The queue refused it. Its content is still saved, as a draft.
        resetRun = null;
        const outcome = await persist(options);
        if (outcome === "saved" && isCurrentTarget(target)) {
          setSession({ statusIssue: { action: "queued_to_publish", message: describeCmsError(error), fields: fieldsOfError(collection, error) } });
        }
        return outcome;
      }
      const conflict = isCmsError(error) && error.code === "conflict";
      if (isCurrentTarget(target)) {
        // A deleted item has nothing saved: it takes the save path, which keeps the edits.
        if (options.asStatusAction && !conflict && !(isCmsError(error) && error.code === "not_found")) {
          setSession({ statusIssue: { action: options.asStatusAction, message: describeCmsError(error), fields: fieldsOfError(collection, error) } });
        } else {
          const outcome = outcomeOf(error);
          // The API names the records that still point at a value it refused to move: show them now
          // and re-read the index (it did not know them).
          const references = isCmsError(error) && error.code === "validation" ? (error.details as { references?: unknown } | undefined)?.references : undefined;
          if (Array.isArray(references) && references.length) {
            setSession({ referenceUses: references as ReferenceUse[] });
            void reloadReferenceUses(data, collection.id);
          }
          const interrupted = isCmsError(error) && error.code === "unauthorized";
          setSession({
            saveIssue: interrupted ? interruptedSave : describeCmsError(error),
            hasConflict: conflict,
            saveIssueKind: interrupted ? "session" : outcome === "conflict" ? "conflict" : outcome === "invalid" ? "invalid" : isCmsError(error) && error.code === "not_found" ? "missing" : "failed",
            // A refused save (duplicate slug, bad value) is fixed in a field, not retried.
            fieldErrors: outcome === "invalid" ? fieldsOfError(collection, error) : NO_FIELD_ERRORS
          });
          if (isCmsError(error) && error.code === "not_found") getQueue()?.pause();
        }
      }
      return isCmsError(error) && error.code === "unauthorized" ? "invalid" : outcomeOf(error);
    } finally {
      savesInFlight -= 1;
      if (savesInFlight === 0) setSession({ isSaving: false });
    }
  }

  /**
   * Switches the session to another record (or none). In-flight saves and
   * uploads keep their global busy flags; everything record-specific resets.
   */
  function openSession(recordId: string | null, record: CmsRecord | null = null, focus: EditorFocusIntent | null = null) {
    const { selectedId, paymentId } = store.get().session;
    const leaving = selectedId ?? paymentId;
    const abandoned = untouchedNew;
    if (abandoned && abandoned.recordId !== recordId) {
      // Forgotten in this browser only once it is gone (see discardUntouched).
      untouchedNew = null;
      void discardUntouched(abandoned);
    }
    if (claimedRecordId && claimedRecordId !== recordId && abandoned?.recordId !== claimedRecordId) {
      releaseRecordClaim?.();
      releaseRecordClaim = null;
      recordClaimDone = null;
      claimedRecordId = null;
    }
    if (recordId === null && leaving) {
      // Back to the table: focus the row just left — or, when that was an
      // untouched New record (removed now), the first other row.
      returnFocusId = abandoned?.recordId !== leaving ? leaving : (selectors.filteredRecords(store.get()).find((record) => record.id !== leaving)?.id ?? null);
    }
    viewGeneration += 1;
    editGeneration = editorGeneration();
    resetRun = null;
    focusIntent = recordId && focus ? { generation: viewGeneration, target: focus } : null;
    disposeQueue();
    setSession((session) => ({
      ...initialSessionState,
      selectedId: recordId,
      draft: record,
      lastSaved: record,
      isSaving: savesInFlight > 0,
      // Uploads started by the previous session are not this record's.
      uploadingField: uploadingFieldFor(viewGeneration),
      loadAttempt: session.loadAttempt,
      autosave: idleAutosave
    }));
  }

  const actions: RecordSessionActions = {
    async discardAbandonedNew() {
      const left = readUntouchedNew(untouchedNewKey);
      if (!left) return;
      const claim = await claimWorkspaceRecord(left.recordId, "exclusive", true);
      // An active editor still owns this untouched record, including when the
      // browser cloned its sessionStorage into a duplicated tab.
      if (!claim.acquired) return;
      try {
        const record = await data.getRecord(left.collectionId, left.recordId);
        // Edited (even elsewhere) or live since: it is somebody's work now.
        if (record.modifiedAt !== left.modifiedAt || record.liveValues) {
          forgetUntouchedNew(untouchedNewKey, left.recordId);
          return;
        }
        await discardUntouched(left, claim.release);
      } catch {
        // Already gone, or unreachable: nothing to clean up. Keep the marker
        // on transient failures so the same tab can retry on its next start.
      } finally {
        claim.release();
      }
    },

    syncReferenceUses() {
      const collection = activeCollection();
      const saved = store.get().session.lastSaved;
      let uses: ReferenceUse[] | null = [];
      if (collection && saved && isReferencedCollection(collection.id)) {
        void loadReferenceUses(data, collection.id); // a no-op while fresh; settles → sync again
        uses = recordReferenceUses(data, collection.id, saved);
      }
      if (!sameUses(store.get().session.referenceUses, uses)) setSession({ referenceUses: uses });
    },

    select(recordId, field) {
      // Clear stale cached drafts before a new selection. Confirmed navigation
      // discards first; every re-open then reads authoritative data.
      openSession(recordId, null, field ? { field } : "heading");
    },

    openPayment(paymentId) {
      openSession(null);
      setSession({ paymentId });
    },

    load(collectionId, recordId) {
      let active = true;
      const key = recordKey({ collectionId, recordId });
      const read = async () => {
        if (claimedRecordId !== recordId) {
          const claim = await claimWorkspaceRecord(recordId, "shared", false);
          if (!active || !meta.isCurrentRecord(collectionId, recordId)) {
            claim.release();
            return null;
          }
          if (claim.acquired) {
            releaseRecordClaim?.();
            releaseRecordClaim = claim.release;
            recordClaimDone = claim.done;
            claimedRecordId = recordId;
          }
        }
        for (let attempt = 0; ; attempt++) {
          // A save of this record still in flight (e.g. sent just before
          // leaving it) must land before we read, or we would show the old copy.
          await settleSavesFor(key);
          const completedBefore = completedSaves.get(key) ?? 0;
          const record = await data.getRecord(collectionId, recordId);
          const overlapped = (completedSaves.get(key) ?? 0) !== completedBefore || pendingSaves.has(key);
          if (!overlapped || attempt >= 2) return record;
        }
      };
      setSession({ loadError: null });
      read()
        .then((record) => {
          if (active && record && meta.isCurrentRecord(collectionId, recordId)) {
            const statusIssue = pendingStatusIssues.get(record.id) ?? null;
            pendingStatusIssues.delete(record.id);
            setSession({ draft: record, lastSaved: record, statusIssue });
          }
        })
        .catch((error) => {
          if (active && inboxRefused(collectionId, error)) return store.set(removeInbox);
          if (active) setSession({ loadError: describeCmsError(error) });
        });
      return () => {
        active = false;
      };
    },

    retryLoad() {
      setSession((session) => ({ loadError: null, loadAttempt: session.loadAttempt + 1 }));
    },

    async settleUploads() {
      const generation = viewGeneration;
      for (;;) {
        const mine = [...uploads.values()].filter((upload) => upload.target.generation === generation);
        if (mine.length === 0) return;
        await Promise.allSettled(mine.map((upload) => upload.done));
      }
    },

    async shutdown() {
      if (untouchedNew) {
        const abandoned = untouchedNew;
        untouchedNew = null;
        void discardUntouched(abandoned);
      }
      const current = queue?.instance;
      try {
        if (current && meta.autosaves()) await current.flush();
      } finally {
        current?.dispose();
        if (current && queue?.instance === current) queue = null;
      }
      if (!untouchedNew) {
        releaseRecordClaim?.();
        releaseRecordClaim = null;
        recordClaimDone = null;
        claimedRecordId = null;
      }
    },

    updateValue(fieldKey, value) {
      if ((selectDraftRecord(store.get())?.values[fieldKey] ?? null) !== value) resetRun = null;
      if (!isEditorLocked()) editGeneration = editorGeneration();
      const state = store.get();
      if (!state.session.draft) return;
      setUntouchedNew(null);
      const collection = activeCollection();
      setSession((session) => {
        if (!session.draft) return {};
        // A never-live record's slug follows its title until the slug is edited by hand —
        // and never once other records point at it.
        const slug = collection ? linkedSlugUpdate(collection, session.draft, fieldKey, value, slugInUse(collection, session.lastSaved)) : null;
        const draft = { ...session.draft, values: { ...session.draft.values, [fieldKey]: value, ...(slug ? { [slug.key]: slug.value } : {}) } };
        // A field a refused save named loses its inline error once edited (the banner stays until the next save).
        const remaining = session.fieldErrors.some((item) => item.field === fieldKey) ? session.fieldErrors.filter((item) => item.field !== fieldKey) : session.fieldErrors;
        const fieldErrors = remaining.length ? remaining : NO_FIELD_ERRORS;
        // A field a refused status change named drops out once edited; with none left the issue clears.
        let statusIssue = session.statusIssue;
        if (statusIssue && statusIssue.fields.some((item) => item.field === fieldKey || item.field === slug?.key)) {
          const fields = statusIssue.fields.filter((item) => item.field !== fieldKey && item.field !== slug?.key);
          statusIssue = fields.length ? { ...statusIssue, fields } : null;
        }
        return { draft, statusIssue, fieldErrors };
      });
      if (selectDraftRecord(store.get())) getQueue()?.edit();
    },

    async save() {
      if (!isEditorLocked()) editGeneration = editorGeneration();
      await actions.settleUploads();
      const instance = getQueue();
      if (!instance) return true;
      return instance.flush();
    },

    async flush() {
      // An upload in progress is pending work too: its result is part of what must be saved.
      await actions.settleUploads();
      // Explicit-save collections never save behind the editor's back; their
      // navigation guard asks to discard instead.
      if (!meta.autosaves()) return !selectIsDirty(store.get());
      // Blur fires on the way to Retry. Entering the queue here would flip
      // its label to Saving and remove the button before the click lands.
      if (editGeneration !== editorGeneration() && selectIsDirty(store.get())) {
        if (!store.get().session.saveIssue) setSession({ saveIssue: interruptedSave, saveIssueKind: "session" });
        return false;
      }
      const instance = getQueue();
      if (!instance) return true;
      return instance.flush();
    },

    async retry() {
      if (!isEditorLocked()) editGeneration = editorGeneration();
      const instance = getQueue();
      if (!instance) return true;
      return instance.retry();
    },

    async saveAsNew() {
      const collection = activeCollection();
      const start = selectDraftRecord(store.get());
      const target = currentTarget();
      if (!collection || !start || !target || !canCreate(collection) || store.get().session.saveIssueKind !== "missing") return false;
      setSession({ isSaving: true });
      try {
        const created = await data.createRecord(collection.id, start.values);
        if (!isCurrentTarget(target)) {
          // The guarded editor normally cannot leave while the deleted draft
          // has unsaved work. If the view was replaced anyway, keep the newly
          // created copy in the list rather than binding it to another view.
          const { records } = await data.listRecords(collection.id);
          list.setRecords(collection.id, records);
          return false;
        }
        const { records } = await data.listRecords(collection.id);
        if (!isCurrentTarget(target)) {
          if (meta.isCurrentCollection(collection.id)) list.setRecords(collection.id, records);
          return false;
        }
        const current = selectDraftRecord(store.get()) ?? start;
        const copied = mergeRecordResponse(start, current, created, { preserveConcurrentStatus: false });
        list.setRecords(collection.id, records);
        openSession(created.id, created, "heading");
        if (!areValuesEqual(copied.values, created.values)) {
          setSession({ draft: copied, lastSaved: created });
          getQueue()?.edit();
        }
        return true;
      } catch (error) {
        if (isCurrentTarget(target)) {
          setError(`Couldn't save a new item: ${describeCmsError(error)}`);
          setSession({ isSaving: false });
        }
        return false;
      }
    },

    async changeStatus(status) {
      // A newly chosen action is explicit. A status action already queued when
      // the session ended still carries the prior generation.
      if (!isEditorLocked() && !selectIsDirty(store.get())) editGeneration = editorGeneration();
      const instance = getQueue();
      const expect = currentTarget();
      if (!instance || !expect) return false;
      setUntouchedNew(null);
      resetRun = null;
      // 1. Pending edits are saved as an ordinary save first, so a refused
      //    status change can never leave content unsaved. If that save fails
      //    it is a save problem (Couldn't save / conflict) and nothing else runs.
      if (!(await instance.flush())) return false;
      // 2. The status change itself. A refusal is a status issue (the content
      //    is saved) and is never retried automatically; a conflict keeps the
      //    conflict path.
      const saved = (await instance.run(async () => {
        const record = selectDraftRecord(store.get());
        const current = activeCollection();
        if (status === "queued_to_publish" && resetRun && record?.liveValues && current && isCurrentTarget(expect) && !hasChanges(current, record)) {
          // Its last change was reset while it was being saved, so there is nothing to queue until that is undone.
          resetRun.leftQueue = true;
          return "saved";
        }
        return persist({ status, expect, asStatusAction: status });
      })) === "saved";
      // Taken out of the queue on purpose, so undoing a reset made meanwhile must not put it back.
      if (saved && status !== "queued_to_publish" && isCurrentTarget(expect)) resetRun = null;
      return saved;
    },

    dismissStatusIssue() {
      setSession({ statusIssue: null });
    },

    setPendingStatusIssue(recordId, issue) {
      if (store.get().session.selectedId === recordId && selectDraftRecord(store.get())) setSession({ statusIssue: issue });
      else pendingStatusIssues.set(recordId, issue);
    },

    peekFocusIntent() {
      return focusIntent && focusIntent.generation === viewGeneration ? focusIntent.target : null;
    },

    consumeFocusIntent() {
      focusIntent = null;
    },

    peekReturnFocus() {
      return returnFocusId;
    },

    consumeReturnFocus() {
      returnFocusId = null;
    },

    setReturnFocus(recordId) {
      returnFocusId = recordId;
    },

    async revertToLive() {
      resetRun = null;
      if (!isEditorLocked()) editGeneration = editorGeneration();
      const instance = getQueue();
      const draftRecord = selectDraftRecord(store.get());
      if (!instance || !draftRecord?.liveValues) return false;
      const live = draftRecord.liveValues;
      // Every field the live snapshot does not carry is cleared, so no draft
      // value (an image added later, a JSON blob) survives the revert.
      const values: Record<string, CmsRecordValue> = {};
      for (const key of new Set([...Object.keys(draftRecord.values), ...Object.keys(live)])) values[key] = live[key] ?? null;
      // Install the live values locally first: the editor shows them at once
      // and a save failure leaves them as an ordinary unsaved draft.
      setSession((session) => (session.draft?.id === draftRecord.id ? { draft: { ...session.draft, values } } : {}));
      // "draft" + values equal to the snapshot is resolved by the API to
      // "published" (a queued record leaves the queue: nothing is left to
      // publish); clients never send "published" themselves.
      const expect = currentTarget();
      if (!expect) return false;
      return (await instance.run(() => persist({ status: "draft", values, expect }))) === "saved";
    },

    resetField(fieldKey) {
      const collection = activeCollection();
      const before = selectDraftRecord(store.get());
      const target = currentTarget();
      const field = collection?.fields.find(({ key }) => key === fieldKey);
      if (!collection || !field || !target || !before?.liveValues || !fieldDiffersFromLive(before, field)) return null;
      const live = before.liveValues;
      const keys = fieldValueKeys(collection.id, fieldKey);
      const run = (resetRun ??= { leftQueue: false });
      const put = (values: Record<string, CmsRecordValue>) => {
        const sameRun = resetRun === run;
        for (const key of keys) actions.updateValue(key, values[key] ?? null);
        if (sameRun) resetRun = run; // Part of the run, not an edit that ends it.
        void actions.flush();
      };
      put(live);
      return {
        otherChanges: changedFields(collection, selectDraftRecord(store.get()) ?? before).length,
        undo() {
          const current = isCurrentTarget(target) ? selectDraftRecord(store.get()) : null;
          // Written again since the reset: the newer text stays.
          if (!current || comparableValue(field, current.values[fieldKey]) !== comparableValue(field, live[fieldKey])) return;
          put(before.values);
        }
      };
    },

    onRestored(record) {
      const collection = activeCollection();
      if (!collection || !meta.isCurrentRecord(collection.id, record.id)) return;
      resetRun = null;
      invalidateReferenceLabels(collection.id);
      invalidateReferenceUses(collection.id);
      setSession({
        draft: record, lastSaved: record, statusIssue: null, saveIssue: null, hasConflict: false,
        saveIssueKind: null, fieldErrors: NO_FIELD_ERRORS
      });
      list.replaceRecord(collection.id, record);
      void refreshCollections();
    },

    async reload() {
      const collection = activeCollection();
      const state = store.get();
      const recordId = state.session.selectedId;
      if (!collection || !recordId) return;
      resetRun = null;
      setError(null);
      const collectionId = collection.id;
      const generation = viewGeneration;
      const draftAtStart = selectDraftRecord(state);
      const lastSavedAtStart = state.session.lastSaved;
      try {
        const record = await data.getRecord(collectionId, recordId);
        if (generation !== viewGeneration || !meta.isCurrentRecord(collectionId, record.id)) return;
        // Never regress the saved baseline with a read older than a save that landed meanwhile.
        if (store.get().session.lastSaved !== lastSavedAtStart) {
          setSession({ saveIssue: null, hasConflict: false });
          getQueue()?.resume();
          return;
        }
        setSession((session) => ({
          draft: session.draft?.id === record.id && draftAtStart ? mergeRecordResponse(draftAtStart, session.draft, record) : session.draft,
          lastSaved: session.lastSaved?.id === record.id ? record : session.lastSaved,
          saveIssue: null,
          hasConflict: false
        }));
        getQueue()?.resume();
      } catch (error) {
        setError(describeCmsError(error));
      }
    },

    discard() {
      setSession((session) => ({ draft: session.lastSaved, saveIssue: null, hasConflict: false, saveIssueKind: null, fieldErrors: NO_FIELD_ERRORS }));
      queue?.instance.resume();
    },

    async create() {
      const collection = activeCollection();
      if (!collection || createInFlight) return;
      // The record being left keeps its pending edits (autosave), or the switch is abandoned.
      if (store.get().session.selectedId && !(await leaveOpenRecord("creating a new item"))) return;
      const collectionId = collection.id;
      const generation = viewGeneration;
      createInFlight = true;
      setError(null);
      try {
        const record = await data.createRecord(collectionId, createDefaultsFor(collection));
        invalidateReferenceLabels(collectionId);
        invalidateReferenceUses(collectionId);
        const { records } = await data.listRecords(collectionId);
        await refreshCollections();
        if (generation !== viewGeneration || !meta.isCurrentCollection(collectionId)) return;
        list.setRecords(collectionId, records);
        openSession(record.id, record, "title");
        await setUntouchedNew({ collectionId, recordId: record.id, modifiedAt: record.modifiedAt });
      } catch (error) {
        setError(describeCmsError(error));
      } finally {
        createInFlight = false;
      }
    },

    async duplicate() {
      const collectionAtStart = activeCollection();
      if (!collectionAtStart || !selectDraftRecord(store.get()) || !canCreate(collectionAtStart) || createInFlight) return;
      // Duplicate leaves the original: its pending edits (a debounce, an
      // upload, a drag-reorder made without editor focus) are saved first,
      // and a failed save abandons the duplicate instead of dropping them.
      if (!(await leaveOpenRecord("duplicating"))) return;
      setUntouchedNew(null);
      const collection = activeCollection();
      const state = store.get();
      const draftRecord = selectDraftRecord(state);
      if (!collection || collection.id !== collectionAtStart.id || !draftRecord || createInFlight) return;
      const collectionId = collection.id;
      const generation = viewGeneration;
      createInFlight = true;
      setError(null);
      try {
        const values: Record<string, CmsRecordValue> = { ...draftRecord.values };

        // System identifiers must not carry into the copy; the backend assigns new ones.
        for (const field of collection.fields) {
          if (field.type === "readonly") delete values[field.key];
        }

        const titleKey = collection.titleField;
        if (titleKey && typeof values[titleKey] === "string" && values[titleKey]) {
          values[titleKey] = `${values[titleKey]} (copy)`;
        }

        // Copies are new drafts with distinct unique identifiers; never re-use
        // a live slug or an operational unique field from the original item.
        // A page alone cannot prove that a copy slug is free.
        const existing = state.list.articlePage || state.list.loadError ? (await data.listRecords(collectionId)).records : state.list.records;
        if (generation !== viewGeneration || !meta.isCurrentCollection(collectionId)) return;
        for (const field of collection.fields) {
          if (field.type === "slug" && field.unique !== false) {
            const base = String(values[field.key] || "item") + "-copy";
            const used = new Set(existing.map((record) => String(record.values[field.key] || "")));
            let candidate = base;
            let suffix = 2;
            while (used.has(candidate)) candidate = `${base}-${suffix++}`;
            values[field.key] = candidate;
          } else if (field.unique) {
            values[field.key] = "";
          }
        }

        // Duplicating starts an editable New record. Required fields can be
        // blank until its first explicit Save (especially for data-mode
        // records); CSV import is a completed batch write and validates them.
        const copy = await data.createRecord(collectionId, values);
        invalidateReferenceLabels(collectionId);
        invalidateReferenceUses(collectionId);
        const { records } = await data.listRecords(collectionId);
        await refreshCollections();
        if (generation !== viewGeneration || !meta.isCurrentCollection(collectionId)) return;
        list.setRecords(collectionId, records);

        if (copy) openSession(copy.id, copy, "title");
      } catch (error) {
        setError(describeCmsError(error));
      } finally {
        createInFlight = false;
      }
    },

    async uploadAsset(field, file) {
      const collection = activeCollection();
      if (!collection || !selectDraftRecord(store.get())) return;
      await runUpload(field.key, `"${file.name}"`, async () => {
        if (field.type === "image") await assertShowableImage(file);
        const [result, dimensions] = await Promise.all([
          storage.uploadAsset(collection.id, field.key, file),
          field.type === "image" ? getImageDimensions(file) : Promise.resolve(null)
        ]);
        // The record only ever stores the URL, so the real file name/size must
        // be captured now — nothing about the URL itself carries them.
        rememberAssetMeta(result.url, { fileName: result.fileName, size: result.size });
        return (current) => {
          let nextValue: CmsRecordValue;
          if (field.type === "image") {
            nextValue = serializeImageValue({
              src: result.url,
              fileName: result.fileName,
              size: result.size,
              ...(dimensions ? { width: dimensions.width, height: dimensions.height } : {}),
              // Replacing the file keeps the editor's alt text.
              alt: parseImageValue(current.values[field.key])?.alt
            });
          } else if (field.type === "video") {
            nextValue = serializeVideoValue({ src: result.url, fileName: result.fileName, size: result.size, ...(file.type ? { contentType: file.type } : {}) });
          } else if (field.type === "file") {
            nextValue = serializeFileValue({ src: result.url, fileName: result.fileName, size: result.size, ...(file.type ? { contentType: file.type } : {}) });
          } else if (field.type === "link") {
            nextValue = serializeLinkValue({ type: "file", href: result.url, target: parseLinkValue(current.values[field.key])?.target ?? "_self", fileName: result.fileName, size: result.size, contentType: file.type });
          } else {
            nextValue = result.url;
          }
          return { ...current.values, [field.key]: nextValue };
        };
      });
    },

    /** Appends every successfully uploaded file to a gallery, in input order; failures keep the rest. */
    async uploadGallery(field, files) {
      const collection = activeCollection();
      const draftRecord = selectDraftRecord(store.get());
      if (!collection || !draftRecord || files.length === 0) return;

      const currentCount = parseImageGallery(draftRecord.values[field.key]).length;
      const availableSlots = field.maxItems === undefined ? files.length : Math.max(0, field.maxItems - currentCount);
      const filesToUpload = files.slice(0, availableSlots);
      const skippedCount = files.length - filesToUpload.length;
      if (filesToUpload.length === 0) {
        setError(`Maximum of ${field.maxItems} images reached.`);
        return;
      }

      let failure: string | null = null;
      await runUpload(field.key, filesToUpload.length === 1 ? `"${filesToUpload[0].name}"` : `${filesToUpload.length} images`, async () => {
        const outcomes = await Promise.allSettled(
          filesToUpload.map(async (file): Promise<ImageValue> => {
            await assertShowableImage(file);
            const [result, dimensions] = await Promise.all([storage.uploadAsset(collection.id, field.key, file), getImageDimensions(file)]);
            rememberAssetMeta(result.url, { fileName: result.fileName, size: result.size });
            return { src: result.url, fileName: result.fileName, size: result.size, ...(dimensions ? { width: dimensions.width, height: dimensions.height } : {}) };
          })
        );
        const succeeded = outcomes.flatMap((outcome) => (outcome.status === "fulfilled" ? [outcome.value] : []));
        const failedCount = outcomes.length - succeeded.length;
        const reason = outcomes.find((outcome): outcome is PromiseRejectedResult => outcome.status === "rejected")?.reason;
        if (failedCount > 0 || skippedCount > 0) {
          const rejectedCount = failedCount + skippedCount;
          failure =
            succeeded.length === 0
              ? `Unable to add ${rejectedCount} file${rejectedCount === 1 ? "" : "s"}.`
              : `Unable to add ${rejectedCount} of ${files.length} files — kept the rest.`;
          if (reason) failure = `${failure} ${describeCmsError(reason)}`;
        }
        if (succeeded.length === 0) return null;
        return (current) => ({ ...current.values, [field.key]: serializeImageGallery([...parseImageGallery(current.values[field.key]), ...succeeded]) });
      });
      if (failure) setError(failure);
    },

    /**
     * Replaces one gallery item, keeping its alt text. The gallery may change
     * while the file uploads, so the image is found again by its file.
     */
    async trackUpload(fieldKey, fileLabel, work) {
      await runUpload(fieldKey, fileLabel, async (target) => {
        if (await work()) return null;
        // Left the record: runUpload says so. Still on it: the list changed or was reopened.
        if (!meta.isCurrentRecord(target.collectionId, target.recordId)) return () => null;
        setError(`${fileLabel} finished uploading but was not added. Upload it again.`);
        return null;
      });
    },

    async uploadGalleryItem(field, index, file) {
      const collection = activeCollection();
      const draft = selectDraftRecord(store.get());
      const original = draft ? parseImageGallery(draft.values[field.key])[index] : undefined;
      if (!collection || !original) return;
      let removed = false;
      await runUpload(field.key, `"${file.name}"`, async () => {
        await assertShowableImage(file);
        const [result, dimensions] = await Promise.all([storage.uploadAsset(collection.id, field.key, file), getImageDimensions(file)]);
        rememberAssetMeta(result.url, { fileName: result.fileName, size: result.size });
        return (current) => {
          const replacement = { src: result.url, fileName: result.fileName, size: result.size, ...(dimensions ? { width: dimensions.width, height: dimensions.height } : {}) };
          const nextItems = replaceGalleryItem(parseImageGallery(current.values[field.key]), { index, src: original.src }, replacement);
          removed = nextItems === null;
          return nextItems ? { ...current.values, [field.key]: serializeImageGallery(nextItems) } : null;
        };
      });
      if (removed) setError(`"${file.name}" finished uploading after the image it replaces was removed, so it was not added.`);
    },

    reset() {
      openSession(null);
    }
  };

  return { actions, meta };
}
