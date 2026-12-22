import { useEffect, useRef, type ReactNode } from "react";
import type { CmsCollectionSummary, CmsRecord, PublishStatus } from "../../cms/types";
import { isUnsaved } from "../../lib/unsaved-record";
import { useToast } from "../atoms";
import { CardMenu, type CardMenuItem } from "../dashboard/card-menu";
import * as RecordEditor from "./record-editor";
import * as Layout from "./record-editor-layout";

type SettingsRecordState = {
  draft: CmsRecord | null;
  isDirty: boolean;
  isSaving: boolean;
  hasConflict: boolean;
  uploadingField: string | null;
  discard: () => Promise<void> | void;
  onRestored: (record: CmsRecord) => void;
  revertToLive: () => Promise<unknown>;
};

const noop = () => {};

type RequestedStatus = Exclude<PublishStatus, "published">;

/**
 * Why the screen cannot save right now, and how to show the user where to fix
 * it. Trying to save shows `reason` in an error toast (titled `title`) with
 * Show field, and takes the user to the field.
 */
export type SaveBlock = { reason: string; show: () => void; title?: string };

/** The record a settings screen saves: given, the header shows its save state, status and publish actions. */
export type SettingsHeaderEditor = {
  /** E.g. invalid JSON-LD: the header names the reason, and Save, a publish action or ⌘S shows the field instead of saving. */
  blocked?: SaveBlock | null;
  collection: CmsCollectionSummary;
  /**
   * The screen's own save, so its validation runs before any request: called
   * with no status for Save, or with the target status for a publish action.
   */
  onSave: (status?: RequestedStatus) => Promise<unknown> | void;
  settings: SettingsRecordState;
};

export type SettingsHeaderMoreItem = CardMenuItem;

type SettingsHeaderProps = {
  /** One secondary button beside the publish action, e.g. Rebuild site. */
  action?: ReactNode;
  /** The record this screen saves. Without one the header has no save state (Save=None), status or Save. */
  editor?: SettingsHeaderEditor;
  /** Before the title, e.g. Back to the list on screens too narrow to show it. */
  leading?: ReactNode;
  /** Beside the title, e.g. a page's read-only URL. */
  meta?: ReactNode;
  /** The ⋯ menu's items; omitted, there is no menu. */
  more?: SettingsHeaderMoreItem[];
  /** Hide publishing actions on a screen whose record is published with its parent. */
  publishAction?: boolean;
  saveButton?: boolean;
  statusBadge?: boolean;
  title: ReactNode;
};

/**
 * The header of every settings-style screen and detail view (Site settings,
 * a page, Publishing, a person): one 40px row with the title on the left and,
 * on the right, the save state, status, Queue to publish, secondary action,
 * Save and a single ⋯ menu — the same parts and order as the record editor.
 *
 * With an `editor`, Save stores a draft and never changes the status; a
 * status action saves the current values with the new status in one request;
 * ⌘S / Ctrl+S saves from anywhere on the screen; a save that fails or
 * conflicts shows as a persistent toast. Nothing is ever a silent no-op: a
 * blocked save shows the field to fix, and a request made while a save is in
 * flight runs as soon as it lands.
 */
export function SettingsHeader({ action, editor, leading, meta, more, publishAction = true, saveButton = true, statusBadge = true, title }: SettingsHeaderProps) {
  const heading = (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      {leading}
      <h1 className="m-0 min-w-0 truncate text-title font-semibold text-cms-text outline-none" data-record-heading="" tabIndex={-1}>
        {title}
      </h1>
      {meta}
    </div>
  );
  return (
    <Layout.Header className="bg-cms-bg">
      {editor?.settings.draft ? (
        <EditorHeader
          action={action}
          editor={editor}
          heading={heading}
          more={more}
          publishAction={publishAction}
          saveButton={saveButton}
          statusBadge={statusBadge}
        />
      ) : (
        <>
          {heading}
          <div className="flex shrink-0 items-center gap-2">
            {action}
            {more && more.length > 0 ? <CardMenu items={more} label="More actions" /> : null}
          </div>
        </>
      )}
    </Layout.Header>
  );
}

function EditorHeader({
  action,
  more,
  editor: { blocked = null, collection, onSave, settings },
  heading,
  publishAction,
  saveButton,
  statusBadge
}: {
  action?: ReactNode;
  more?: SettingsHeaderMoreItem[];
  editor: SettingsHeaderEditor;
  heading: ReactNode;
  publishAction: boolean;
  saveButton: boolean;
  statusBadge: boolean;
}) {
  const toast = useToast();
  // The blocked-save toast, closed as soon as the block clears.
  const blockedToast = useRef<string | null>(null);
  const showBlocked = (block: SaveBlock) => {
    block.show();
    const options = {
      tone: "error" as const,
      emphasis: "tinted" as const,
      title: block.title ?? "Check these settings",
      description: block.reason,
      actions: [{ label: "Show field", onClick: block.show }],
      onClose: () => {
        blockedToast.current = null;
      }
    };
    // Base UI's toast manager flushes synchronously; never inside a render or effect phase.
    window.setTimeout(() => {
      if (blockedToast.current) toast.update(blockedToast.current, options);
      else blockedToast.current = toast.push(options);
    }, 0);
  };
  useEffect(() => {
    if (blocked || !blockedToast.current) return;
    const id = blockedToast.current;
    blockedToast.current = null;
    window.setTimeout(() => toast.dismiss(id), 0);
  }, [blocked, toast]);

  // A request made while a save is in flight; run once it lands (fresh closures after the commit).
  const deferred = useRef<{ status?: RequestedStatus } | null>(null);
  const request = (status?: RequestedStatus) => {
    if (blocked) {
      showBlocked(blocked);
      return;
    }
    if (settings.isSaving) {
      deferred.current = { status };
      return;
    }
    return onSave(status);
  };
  useEffect(() => {
    if (settings.isSaving || !deferred.current) return;
    const { status } = deferred.current;
    deferred.current = null;
    if (blocked) showBlocked(blocked);
    else if (status || settings.isDirty) void onSave(status);
  });

  const source = RecordEditor.useLocalSource(
    {
      collection,
      record: settings.draft,
      isDirty: settings.isDirty,
      isSaving: settings.isSaving,
      saveIssue: settings.hasConflict ? "Someone else saved this since you opened it. Reload to get the latest version, then reapply your edits." : null,
      hasConflict: settings.hasConflict,
      uploadingField: settings.uploadingField
    },
    {
      back: noop,
      updateValue: noop,
      uploadAsset: noop,
      uploadGallery: noop,
      uploadGalleryItem: noop,
      save: () => void request(),
      changeStatus: (status) => request(status),
      revertToLive: () => void settings.revertToLive(),
      reload: () => void settings.discard(),
      onRestored: settings.onRestored,
      duplicate: noop,
      delete: noop
    }
  );
  return (
    <RecordEditor.Provider source={source}>
      <RecordEditor.Scope saveShortcut>
        {heading}
        <div className="flex shrink-0 items-center gap-2">
          <RecordEditor.StatusLine>
            {isUnsaved(settings.draft) && !settings.isDirty && !settings.isSaving ? <span className="text-cms-subtle">Using the defaults</span> : <RecordEditor.SaveState />}
          </RecordEditor.StatusLine>
          {statusBadge ? <RecordEditor.Status /> : null}
          <RecordEditor.PublishActions enabled={publishAction} more={more}>
            {action}
            {saveButton ? <RecordEditor.SaveButton /> : null}
          </RecordEditor.PublishActions>
        </div>
        <RecordEditor.IssueToasts />
      </RecordEditor.Scope>
    </RecordEditor.Provider>
  );
}
