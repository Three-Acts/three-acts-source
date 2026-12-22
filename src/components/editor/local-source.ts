import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CmsCollectionSummary, CmsRecord } from "../../cms/types";
import { idleAutosave } from "../../workspace/autosave-queue";
import type { RecordSessionView } from "../../workspace/controller";
import { differsFromLive, NO_FIELD_ERRORS } from "../../workspace/state";
import { createStore, type Store } from "../../workspace/store";
import type { EditorActions, EditorSource } from "./record-editor";

/** What a screen with its own record state reports to the editor parts. */
export type LocalEditorState = {
  collection: CmsCollectionSummary;
  record: CmsRecord | null;
  isDirty: boolean;
  isSaving: boolean;
  saveIssue: string | null;
  hasConflict: boolean;
  fieldErrors?: readonly { field: string; message: string }[];
  uploadingField: string | null;
};

/**
 * An editor source for a screen that owns its record state in React (the
 * redirect and media settings views): feed it state and actions, then
 * compose the parts under `<RecordEditor.Provider source={…}>`. The parts
 * subscribe to a small store kept in step with the latest state before
 * paint; actions always call the latest callbacks. Explicit Save only.
 */
export function useLocalSource(state: LocalEditorState, actions: EditorActions): EditorSource {
  const view: RecordSessionView = {
    collection: state.collection,
    selectedId: state.record?.id ?? null,
    record: state.record,
    lastSaved: null,
    isDirty: state.isDirty,
    isSaving: state.isSaving,
    saveIssue: state.saveIssue,
    hasConflict: state.hasConflict,
    statusIssue: null,
    saveIssueKind: state.saveIssue
      ? state.hasConflict
        ? "conflict"
        : state.fieldErrors?.length
          ? "invalid"
          : "failed"
      : null,
    fieldErrors: state.fieldErrors ?? NO_FIELD_ERRORS,
    loadError: null,
    referenceUses: [],
    uploadingField: state.uploadingField,
    autosave: idleAutosave,
    autosaves: false,
    differsFromLive: state.record ? differsFromLive(state.record, state.collection?.fields ?? []) : false
  };
  const [store] = useState(() => createStore(view));
  const latest = useRef(actions);
  useLayoutEffect(() => {
    latest.current = actions;
    store.set(view);
  });
  // Optional actions decide which controls render, so their presence is part of the source.
  const hasReload = Boolean(actions.reload);
  const hasDiscard = Boolean(actions.discard);
  const hasRevert = Boolean(actions.revertToLive);
  const hasHistory = Boolean(actions.onRestored);
  const hasSaveAsNew = Boolean(actions.saveAsNew);
  return useMemo<EditorSource>(
    () => ({
      store: store as Store<unknown>,
      view: (current) => current as RecordSessionView,
      actions: {
        back: () => latest.current.back(),
        updateValue: (key, value) => latest.current.updateValue(key, value),
        uploadAsset: (field, file) => latest.current.uploadAsset(field, file),
        uploadGallery: (field, files) => latest.current.uploadGallery(field, files),
        uploadGalleryItem: (field, index, file) => latest.current.uploadGalleryItem(field, index, file),
        save: () => latest.current.save(),
        saveAsNew: hasSaveAsNew ? () => latest.current.saveAsNew?.() : undefined,
        changeStatus: (status) => latest.current.changeStatus(status),
        reload: hasReload ? () => latest.current.reload?.() : undefined,
        onRestored: hasHistory ? record => latest.current.onRestored?.(record) : undefined,
        discard: hasDiscard ? () => latest.current.discard?.() : undefined,
        revertToLive: hasRevert ? () => latest.current.revertToLive?.() : undefined,
        duplicate: () => latest.current.duplicate(),
        delete: () => latest.current.delete(),
        // Where focus goes when the editor opens (Root reads it once per record).
        peekFocusIntent: () => latest.current.peekFocusIntent?.() ?? null,
        consumeFocusIntent: () => latest.current.consumeFocusIntent?.()
      }
    }),
    [hasDiscard, hasHistory, hasReload, hasRevert, hasSaveAsNew, store]
  );
}
