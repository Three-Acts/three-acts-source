import type { PublishStatus } from "../../cms/types";
import type { AutosaveSnapshot } from "../../workspace/autosave-queue";
import type { RecordSessionView } from "../../workspace/controller";

export type SaveStateInput = {
  autosaves: boolean;
  autosave: AutosaveSnapshot;
  isDirty: boolean;
  isSaving: boolean;
  isUploading: boolean;
  saveIssue: string | null;
  hasConflict: boolean;
  /** A refused save (e.g. a duplicate slug) is fixed in a field, not retried. */
  saveIssueKind?: RecordSessionView["saveIssueKind"];
};

export type SaveStateKind = "uploading" | "saving" | "missing" | "conflict" | "invalid" | "failed" | "unsaved" | "saved";

/**
 * One label per save state, always stating what is true right now. Order
 * matters: an upload or save in progress wins over an older failure, and a
 * conflict wins over a plain failure because only Reload resolves it.
 */
export function describeSaveState(input: SaveStateInput): { kind: SaveStateKind; label: string } {
  if (input.isUploading) return { kind: "uploading", label: "Uploading…" };
  if (input.isSaving || input.autosave.phase === "saving") return { kind: "saving", label: "Saving…" };
  if (input.saveIssueKind === "missing") return { kind: "missing", label: "Deleted elsewhere" };
  if (input.hasConflict || input.autosave.phase === "paused") return { kind: "conflict", label: "Not saved — changed elsewhere" };
  if (input.saveIssue && input.saveIssueKind === "invalid") return { kind: "invalid", label: "Not saved" };
  if (input.saveIssue || input.autosave.phase === "failed") return { kind: "failed", label: input.autosaves ? "Couldn't save" : "Changes not saved" };
  if (input.isDirty) return { kind: "unsaved", label: "Unsaved changes" };
  return { kind: "saved", label: "Saved" };
}

export type PublishActionKind = "queue" | "unqueue" | "unpublish";

export type PublishActionsPlan = {
  /** The status the record will have once pending edits are saved. */
  effectiveStatus: PublishStatus;
  /** The one prominent action, or null when there is nothing to publish. */
  primary: PublishActionKind | null;
  /** Menu actions; never includes the primary and never a no-op. */
  secondary: PublishActionKind[];
};

/**
 * Contextual publish actions — never one that does nothing:
 * - not published / draft → Queue to publish (+ Unpublish when a live version exists)
 * - queued → no primary (it is queued); Move back to draft (+ Unpublish when live)
 * - published and unchanged → no primary; Unpublish in the menu
 * A published record whose working values already differ from the live
 * snapshot is a draft in waiting: the next save makes it one.
 */
export function planPublishActions(status: PublishStatus, hasLiveVersion: boolean, differsFromLive: boolean): PublishActionsPlan {
  const effectiveStatus: PublishStatus = status === "published" && differsFromLive ? "draft" : status;
  const unpublish: PublishActionKind[] = hasLiveVersion ? ["unpublish"] : [];

  switch (effectiveStatus) {
    case "queued_to_publish":
      return { effectiveStatus, primary: null, secondary: ["unqueue", ...unpublish] };
    case "published":
      return { effectiveStatus, primary: null, secondary: unpublish };
    case "draft":
    case "not_published":
    default:
      return { effectiveStatus, primary: "queue", secondary: unpublish };
  }
}

/**
 * The save state of an editor session. Deliberately blind to `statusIssue`:
 * a refused status change (e.g. queueing without a required field) does not
 * mean the content failed to save.
 */
export function saveStateOf(view: Pick<RecordSessionView, "autosaves" | "autosave" | "isDirty" | "isSaving" | "uploadingField" | "saveIssue" | "hasConflict" | "saveIssueKind">) {
  return describeSaveState({
    autosaves: view.autosaves,
    autosave: view.autosave,
    isDirty: view.isDirty,
    isSaving: view.isSaving,
    isUploading: view.uploadingField !== null,
    saveIssue: view.saveIssue,
    hasConflict: view.hasConflict,
    saveIssueKind: view.saveIssueKind
  });
}

const statusActionTitles: Record<"queued_to_publish" | "draft" | "not_published", string> = {
  queued_to_publish: "Can't queue to publish yet",
  draft: "Couldn't move to draft",
  not_published: "Couldn't unpublish"
};

/**
 * A refused status change: what did not happen (the toast title), then why.
 * Several named fields are listed by label ("2 fields need attention: Cover
 * image, Published at"); one field gives its own message.
 */
export function statusIssueParts(
  issue: { action: keyof typeof statusActionTitles; message: string; fields?: Array<{ field: string; message: string }> },
  labelOf: (field: string) => string = (field) => field
): { title: string; reason: string } {
  const fields = issue.fields ?? [];
  const reason =
    fields.length > 1
      ? `${fields.length} fields need attention: ${fields.map((item) => labelOf(item.field)).join(", ")}`
      : fields.length === 1
        ? fields[0].message
        : issue.message;
  return { title: statusActionTitles[issue.action], reason };
}

/** The refused status change as one line: "Can't queue to publish yet — Published at is required." */
export function describeStatusIssue(
  issue: { action: keyof typeof statusActionTitles; message: string; fields?: Array<{ field: string; message: string }> },
  labelOf: (field: string) => string = (field) => field
): string {
  const { title, reason } = statusIssueParts(issue, labelOf);
  return `${title} — ${reason}`;
}

/**
 * Why a save failed and what happens to the edits, under the save state's
 * own label ("Couldn't save", "Not saved — changed elsewhere") as the toast title.
 */
export function describeSaveIssue(kind: SaveStateInput["saveIssueKind"], message: string, autosaves: boolean): string {
  const sentence = message.trim().replace(/[.!?]+$/, "");
  if (autosaves && kind === "session") return "Your session ended before this draft was saved. Select Retry to save your changes.";
  if (!autosaves) return message;
  if (kind === "missing") return "This item was deleted elsewhere. Your edits are still here; save them as a new item.";
  if (kind === "conflict") return `${sentence}. Autosave is paused until you reload.`;
  if (kind === "invalid") return `${sentence}. Your edit is kept here; change the highlighted field to save it.`;
  return `${sentence}. Your changes are kept here and will be retried.`;
}
