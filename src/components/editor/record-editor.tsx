/* eslint-disable react-refresh/only-export-components */
import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentPropsWithRef, type ReactNode, type RefObject } from "react";
import { ArrowCounterClockwiseIcon, ArrowLeftIcon, CheckIcon, CopyIcon, LockIcon, RadioButtonIcon, SpinnerGapIcon, TrashIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { CardMenu, type CardMenuItem } from "../dashboard/card-menu";
import { cn } from "../../lib/class-names";
import type { CmsField, CmsRecord, CmsRecordValue, ImageGalleryField, PublishStatus } from "../../cms/types";
import { isReadOnlyField } from "../../cms/types";
import { hasVersionHistory } from "../../cms/version-history";
import { VersionHistoryDialog } from "./version-history";
import { formatDateTime } from "../../lib/format";
import { inventoryGuidance } from "../../lib/product-inventory";
import { canCreate, getRecordTitle, hasPublishWorkflow, isEditable } from "../../lib/records";
import { formatCellMoney, selectOptionLabel } from "../../lib/table-values";
import { UNSAVED_ID } from "../../lib/unsaved-record";
import { canDeleteEditorRecord, isTestPayment, orderEditorFields, orderRefundSummary } from "../../lib/order-editor";
import { BareIconButton, Button, ConfirmDialog, DetailList, DetailRow, focusRing, showsLiveMarker, StatusBadge, StatusPill, Tooltip, useToast, type ToastOptions } from "../atoms";
import { WorkspaceContext } from "../../workspace/controller";
import type { RecordSessionView } from "../../workspace/controller";
import { useNavigationGuard, useOptionalNavigationGuard } from "../../workspace/navigation";
import type { EditorFocusIntent, FieldReset, UploadableField } from "../../workspace/record-session";
import { comparableValue, fieldDiffersFromLive } from "../../workspace/state";
import { DeleteRecordsDialog } from "./delete-records-dialog";
import { useStoreSelector, type Store } from "../../workspace/store";
import { useRecordSession, useWorkspaceActions } from "../../workspace/hooks";
import { useSitePublishing } from "../../hooks/use-site-publishing";
import { PaymentDetails } from "../finance/payment-details";
import { EditorSection } from "./editor-section";
import { FieldControl } from "./field-control";
import { fieldFocusTarget } from "./field-focus";
import { FieldLabel } from "./field-label";
import { ArticleRedirect } from "./article-redirect";
import { isManagedPath } from "../../cms/slug-redirect";
import { groupEditorFields } from "./field-groups";
import { describeSaveIssue, planPublishActions, saveStateOf, statusIssueParts, type PublishActionKind } from "./save-state";
import { isSlugLinked } from "../../workspace/slug";
import { describeDeleteImpact, referencedValueFields } from "../../lib/reference-uses";
import { RecordRelations } from "./record-relations";

/** Whether other records point at the saved value of `key` (unknown counts as yes once a value is saved). */
function slugInUse(view: RecordSessionView, key: string): boolean {
  if (!view.collection || !referencedValueFields(view.collection.id).includes(key)) return false;
  if (view.referenceUses === null) return String(view.lastSaved?.values[key] ?? "") !== "";
  return view.referenceUses.length > 0;
}
import * as Layout from "./record-editor-layout";

/**
 * The record editor as composable parts. Every part reads the open record
 * from an editor session source — `{ state, actions }` behind a context —
 * instead of taking the record, callbacks and flags as props. Inside the
 * workspace the source is the workspace record session; anything with its
 * own record state supplies one through `<RecordEditor.Provider>`.
 *
 *   <RecordEditor.Root>
 *     <RecordEditor.Header>
 *       <RecordEditor.Heading>
 *         <RecordEditor.Back />
 *         <RecordEditor.Title><RecordEditor.SaveState /></RecordEditor.Title>
 *       </RecordEditor.Heading>
 *       <RecordEditor.Actions>
 *         <RecordEditor.Status /><RecordEditor.PublishActions><RecordEditor.SaveButton /></RecordEditor.PublishActions>
 *       </RecordEditor.Actions>
 *     </RecordEditor.Header>
 *     <RecordEditor.Alerts />
 *     <RecordEditor.Content />
 *   </RecordEditor.Root>
 */

const READ_ONLY_HINT = "Records in this collection are created by the site and cannot be edited.";

/** What the parts can ask of the session that owns the record. Optional actions hide their controls. */
export type EditorActions = {
  back: () => void;
  updateValue: (fieldKey: string, value: CmsRecordValue) => void;
  uploadAsset: (field: UploadableField, file: File) => void;
  uploadGallery: (field: ImageGalleryField, files: File[]) => void;
  uploadGalleryItem: (field: ImageGalleryField, index: number, file: File) => void;
  save: () => void;
  saveAsNew?: () => void;
  flush?: () => void;
  retry?: () => void;
  changeStatus: (status: Exclude<PublishStatus, "published">) => void | Promise<unknown>;
  revertToLive?: () => void;
  /** Puts one field back to its live value. Without it, no field label offers a reset. */
  resetField?: (fieldKey: string) => FieldReset | null;
  onRestored?: (record: CmsRecord) => void;
  reload?: () => void;
  discard?: () => void;
  duplicate: () => void;
  delete: () => void;
  dismissStatusIssue?: () => void;
  /** Opens a record that points at this one (e.g. an article using this author's slug). */
  openReference?: (use: { collectionId: string; id: string; field?: string }) => void;
  /** Where to put focus when the editor mounts (New/Duplicate → Title, open → heading). */
  peekFocusIntent?: () => EditorFocusIntent | null;
  consumeFocusIntent?: () => void;
};

/** A session implementation: a subscribable state plus actions. */
export type EditorSource = {
  store: Store<unknown>;
  view: (state: unknown) => RecordSessionView;
  actions: EditorActions;
};

const EditorSourceContext = createContext<EditorSource | null>(null);

/** Supplies a non-workspace session (e.g. a settings screen's own record state) to the parts below. */
export function Provider({ children, source }: { children: ReactNode; source: EditorSource }) {
  return <EditorSourceContext.Provider value={source}>{children}</EditorSourceContext.Provider>;
}

/** The workspace record session as an editor source (the default inside the workspace). */
function useWorkspaceSource(): EditorSource | null {
  const controller = useContext(WorkspaceContext);
  const navigation = useOptionalNavigationGuard();
  return useMemo(() => {
    if (!controller) return null;
    const { actions, store, views } = controller;
    const session = actions.session;
    const guard = navigation?.guard ?? ((action: () => void) => action());
    const source: EditorSource = {
      store: store as Store<unknown>,
      view: (state) => views.session(state as Parameters<typeof views.session>[0]),
      actions: {
        back: () => guard(() => session.select(null)),
        updateValue: session.updateValue,
        uploadAsset: (field, file) => void session.uploadAsset(field, file),
        uploadGallery: (field, files) => void session.uploadGallery(field, files),
        uploadGalleryItem: (field, index, file) => void session.uploadGalleryItem(field, index, file),
        save: () => void session.save(),
        saveAsNew: () => void session.saveAsNew(),
        flush: () => void session.flush(),
        retry: () => void session.retry(),
        changeStatus: (status) => session.changeStatus(status),
        revertToLive: () => void session.revertToLive(),
        resetField: session.resetField,
        onRestored: session.onRestored,
        reload: () => void session.reload(),
        discard: session.discard,
        dismissStatusIssue: session.dismissStatusIssue,
        peekFocusIntent: session.peekFocusIntent,
        consumeFocusIntent: session.consumeFocusIntent,
        // Leaving the record: a dirty explicit-save record asks Discard / Cancel, like Back.
        duplicate: () => guard(() => void session.duplicate()),
        openReference: (use) =>
          guard(() => {
            actions.collections.select(use.collectionId);
            session.select(use.id, use.field);
          }),
        delete: () => {
          const view = views.session(store.get());
          if (view.record && selectCanDelete(view)) void actions.list.deleteRecords([view.record.id]);
        }
      }
    };
    return source;
  }, [controller, navigation?.guard]);
}

function useEditorSource(): EditorSource {
  const explicit = useContext(EditorSourceContext);
  const workspace = useWorkspaceSource();
  const source = explicit ?? workspace;
  if (!source) throw new Error("RecordEditor parts need a <WorkspaceProvider> or a <RecordEditor.Provider>.");
  return source;
}

/** Selector hook over the editor session; re-renders only when the selected value changes. */
function useEditor<T>(selector: (view: RecordSessionView) => T, isEqual?: (a: T, b: T) => boolean): T {
  const source = useEditorSource();
  const select = useCallback((state: unknown) => selector(source.view(state)), [selector, source]);
  return useStoreSelector(source.store, select, isEqual);
}

type ConfirmKind = "delete" | "discard" | "reload" | "unpublish" | "revert";

/** Editor-local UI state shared by the parts of one open record. */
type EditorUi = {
  confirm: (kind: ConfirmKind) => void;
  /** Scrolls to and focuses the control of the field showing an inline error. */
  showErrorField: () => void;
  /** After an action replaced or removed the focused control: focus the publish control, else the heading. */
  restoreFocus: () => void;
  /** One-based index of the last field reached by Show field. */
  issueProgress: { current: number; total: number } | null;
};
const EditorUiContext = createContext<EditorUi | null>(null);

function useEditorUi(): EditorUi {
  const value = useContext(EditorUiContext);
  if (!value) throw new Error("RecordEditor parts must be rendered inside <RecordEditor.Root>.");
  return value;
}

// Narrow selectors: each part re-renders only for what it shows.
const selectCollection = (view: RecordSessionView) => view.collection;
const selectCollectionId = (view: RecordSessionView) => view.collection?.id ?? null;
const selectReferenceUses = (view: RecordSessionView) => view.referenceUses;
const selectRecordId = (view: RecordSessionView) => view.record?.id ?? null;
const selectHasRecord = (view: RecordSessionView) => view.record !== null;
const selectCanDelete = (view: RecordSessionView) => canDeleteEditorRecord(view.collection?.id ?? null, view.lastSaved ?? view.record);
const selectProviderOrderStatus = (view: RecordSessionView) => {
  if (selectCanDelete(view)) return undefined;
  return String((view.lastSaved ?? view.record)?.values.status ?? "");
};
const selectRefundSummary = (view: RecordSessionView) => view.collection?.id === "orders"
  ? orderRefundSummary(view.lastSaved ?? view.record)
  : undefined;
const selectDelivery = (view: RecordSessionView) =>
  view.collection?.id === "orders" && Boolean((view.lastSaved ?? view.record)?.values.billingName);
const selectTestPayment = (view: RecordSessionView) => isTestPayment(view.collection?.id ?? "", view.lastSaved ?? view.record);
const selectSavedValues = (view: RecordSessionView) => (view.lastSaved ?? view.record)?.values;
const selectTitle = (view: RecordSessionView) => (view.collection && view.record ? getRecordTitle(view.collection, view.record) : "");
// Autosave sessions serialise every save, so only uploads block actions there;
// explicit-save sessions also wait for the save in flight.
const selectBusy = (view: RecordSessionView) => view.uploadingField !== null || (!view.autosaves && view.isSaving);
const selectDiffersFromLive = (view: RecordSessionView) => view.differsFromLive;
const selectIsSaving = (view: RecordSessionView) => view.isSaving;
const selectPublishStatus = (view: RecordSessionView) => view.record?.publishStatus ?? null;
/** The items editors write and publish. Orders, discounts and redirects share this editor but have no live version to compare with; page and site settings have their own screens. */
const selectIsContentItem = (view: RecordSessionView) => (view.collection ? hasPublishWorkflow(view.collection) && !view.collection.settingsView : false);
const selectHasLive = (view: RecordSessionView) => Boolean(view.record?.liveValues);
const selectIsDirty = (view: RecordSessionView) => view.isDirty;
const selectHasConflict = (view: RecordSessionView) => view.hasConflict;
const selectSaveIssue = (view: RecordSessionView) => view.saveIssue;
const selectAutosaves = (view: RecordSessionView) => view.autosaves;
const selectEditable = (view: RecordSessionView) => (view.collection ? isEditable(view.collection) : false);
const selectPublishable = (view: RecordSessionView) => (view.collection ? hasPublishWorkflow(view.collection) : false);
const selectCreatedAt = (view: RecordSessionView) => view.record?.createdAt ?? "";
const selectModifiedAt = (view: RecordSessionView) => view.record?.modifiedAt ?? "";
// Blind to `statusIssue` on purpose: a refused status change is not a save failure.
const selectSaveState = (view: RecordSessionView) => saveStateOf(view);
const selectStatusIssue = (view: RecordSessionView) => view.statusIssue;
const selectSaveIssueKind = (view: RecordSessionView) => view.saveIssueKind;
const selectFieldErrorCount = (view: RecordSessionView) => view.fieldErrors.length;
const selectFieldErrors = (view: RecordSessionView) => view.fieldErrors;
const sameSaveState = (a: ReturnType<typeof selectSaveState>, b: ReturnType<typeof selectSaveState>) => a.kind === b.kind && a.label === b.label;

/**
 * Frame of the open record. Keyed by record id so confirmations reset
 * when another record opens. Owns the ⌘S / Ctrl+S save-now shortcut and
 * the editor's confirmation dialog.
 */
export function Root(props: ComponentPropsWithRef<"section">) {
  const recordId = useEditor(selectRecordId);
  if (!recordId) return null;
  return <RootContent key={recordId} {...props} />;
}

/**
 * The editor-local UI shared by every part of one record: confirmations
 * (whose text outlives `open`, so it never flips during the exit
 * transition), Show field and focus restoration.
 * Used by `Root` (the full editor) and `Scope` (parts hosted elsewhere).
 */
function useEditorUiController(rootRef: RefObject<HTMLElement | null>) {
  const source = useEditorSource();
  const title = useEditor(selectTitle);
  const hasLive = useEditor(selectHasLive);
  const collectionId = useEditor(selectCollectionId);
  const referenceUses = useEditor(selectReferenceUses);
  const recordId = useEditor(selectRecordId);
  const [confirmation, setConfirmation] = useState<{ kind: ConfirmKind; open: boolean }>({ kind: "delete", open: false });
  const [issueProgress, setIssueProgress] = useState<{
    current: number;
    total: number;
    sourceIssue: unknown;
    sourceFieldErrors: unknown;
  } | null>(null);
  const { actions } = source;
  // Records pointing at this one lose their reference: say so first.
  const impact = collectionId && referenceUses ? describeDeleteImpact(collectionId, referenceUses) : null;
  const deleteDescription = [
    impact,
    hasLive
      ? `“${title}” is live on the site. Deleting it removes it from the site at the next rebuild. To keep the item but take it off the site, Unpublish instead. This cannot be undone.`
      : "This record will be deleted. This cannot be undone."
  ]
    .filter(Boolean)
    .join(" ");
  const unpublishImpact = collectionId && referenceUses ? describeDeleteImpact(collectionId, referenceUses) : null;
  const details: Record<ConfirmKind, { title: string; description: string; label: string; action?: () => void }> = {
    delete: { title: `Delete ${title}?`, description: deleteDescription, label: "Delete", action: actions.delete },
    discard: { title: "Discard unsaved changes?", description: "Your unsaved changes will be replaced with the last saved version.", label: "Discard changes", action: actions.discard },
    reload: {
      title: "Reload the latest version?",
      description: "Your unsaved changes will be replaced with the latest saved version. Copy any text you want to keep before continuing.",
      label: "Reload latest",
      action: actions.reload
    },
    unpublish: {
      title: `Unpublish ${title}?`,
      description: [
        unpublishImpact,
        "This removes the live snapshot, so the next site rebuild takes this item off the website. Its current values are kept as an unpublished draft. To undo edits but stay live, use Revert to live version instead."
      ].filter(Boolean).join(" "),
      label: "Unpublish",
      action: () => actions.changeStatus("not_published")
    },
    revert: {
      title: "Revert to the live version?",
      description: "Every field returns to what the live site shows now. You can still access earlier saves in version history.",
      label: "Revert to live",
      action: actions.revertToLive
    }
  };
  const active = details[confirmation.kind];
  // Show field cycles from the field it showed last; a new refusal starts again from the top.
  const lastShownField = useRef<HTMLElement | null>(null);
  const statusIssue = useEditor(selectStatusIssue);
  const fieldErrors = useEditor(selectFieldErrors);
  useEffect(() => {
    lastShownField.current = null;
  }, [statusIssue, fieldErrors]);
  const currentIssueProgress = issueProgress?.sourceIssue === statusIssue && issueProgress.sourceFieldErrors === fieldErrors ? issueProgress : null;
  const ui = useMemo<EditorUi>(
    () => ({
      confirm: (kind: ConfirmKind) => setConfirmation({ kind, open: true }),
      showErrorField: () => {
        const scope = rootRef.current?.closest("section") ?? rootRef.current;
        const fields = [...(scope?.querySelectorAll("[data-field-error]") ?? [])].flatMap((error) => (error.parentElement ? [error.parentElement] : []));
        // Repeated presses walk through the named fields, wrapping round.
        const last = lastShownField.current;
        const fieldRoot = (last?.isConnected ? fields.find((field) => Boolean(last.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING)) : undefined) ?? fields[0];
        if (!fieldRoot) return;
        lastShownField.current = fieldRoot;
        setIssueProgress({ current: fields.indexOf(fieldRoot) + 1, total: fields.length, sourceIssue: statusIssue, sourceFieldErrors: fieldErrors });
        fieldRoot.scrollIntoView({ block: "center" });
        fieldFocusTarget(fieldRoot)?.focus({ preventScroll: true });
      },
      restoreFocus: () => {
        requestAnimationFrame(() => {
          const root = rootRef.current;
          if (!root || !root.isConnected) return;
          // Only when focus was dropped (the used control was replaced or removed):
          // never pull it back from where an action deliberately sent it (e.g. a field to fix).
          const focused = document.activeElement;
          if (focused && focused !== document.body) return;
          const target =
            root.querySelector<HTMLElement>("[data-publish-actions] button:not([disabled])") ??
            root.querySelector<HTMLElement>("[data-record-heading]") ??
            root.querySelector<HTMLElement>("button:not([disabled])");
          target?.focus();
        });
      },
      issueProgress: currentIssueProgress
    }),
    [currentIssueProgress, fieldErrors, rootRef, statusIssue]
  );
  const dialog = confirmation.open && confirmation.kind === "delete" && actions.openReference && collectionId && recordId ? (
    <DeleteRecordsDialog
      collectionId={collectionId}
      description={active.description}
      ids={[recordId]}
      onClose={() => setConfirmation({ kind: "delete", open: false })}
      onDelete={actions.delete}
      onOpen={actions.openReference}
      title={active.title}
    />
  ) : (
    <ConfirmDialog
      confirmLabel={active.label}
      description={active.description}
      onConfirm={() => active.action?.()}
      onOpenChange={(open) => {
        if (open) return;
        setConfirmation((current) => ({ ...current, open: false }));
        // The dialog's trigger may be gone (Revert, Unpublish): once it has
        // closed, put focus back in the editor instead of on <body>.
        if (confirmation.kind !== "delete") window.setTimeout(ui.restoreFocus, 220);
      }}
      open={confirmation.open}
      title={active.title}
    />
  );
  return { ui, dialog };
}

function RootContent({ children, className, onBlur, ref: consumerRef, ...props }: ComponentPropsWithRef<"section">) {
  const source = useEditorSource();
  const title = useEditor(selectTitle);
  const editable = useEditor(selectEditable);
  const rootRef = useRef<HTMLElement | null>(null);
  const { ui, dialog } = useEditorUiController(rootRef);

  useEffect(() => {
    if (!editable) return;
    function saveFromKeyboard(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        const view = source.view(source.store.get());
        // Autosave sessions queue the save-now behind any save in flight.
        if (view.hasConflict) return;
        if (view.autosaves || (view.uploadingField === null && !view.isSaving)) source.actions.save();
      }
    }
    window.addEventListener("keydown", saveFromKeyboard);
    return () => window.removeEventListener("keydown", saveFromKeyboard);
  }, [editable, source]);

  // Focus where the task continues: Title for a new record, the heading for an opened one.
  useEffect(() => {
    const intent = source.actions.peekFocusIntent?.() ?? null;
    if (!intent) return;
    const frame = requestAnimationFrame(() => {
      const root = rootRef.current;
      if (!root) return;
      source.actions.consumeFocusIntent?.();
      if (typeof intent === "object") {
        const field = root.querySelector<HTMLElement>(`[data-reference-field="${CSS.escape(intent.field.split(".")[0])}"]`);
        if (field) {
          field.scrollIntoView({ block: "center" });
          (field.querySelector<HTMLElement>('button:not([disabled]):not([data-field-reset]), [role="combobox"]:not([disabled])') ?? field).focus({ preventScroll: true });
          return;
        }
      }
      if (intent === "title") {
        const view = source.view(source.store.get());
        const titleLabel = view.collection?.fields.find((field) => field.key === view.collection?.titleField)?.label;
        const label = [...root.querySelectorAll("label")].find((item) => item.textContent?.replace("*", "").trim() === titleLabel);
        const control = (label?.htmlFor ? document.getElementById(label.htmlFor) : null) ?? label?.parentElement?.querySelector<HTMLElement>('input, textarea, [contenteditable="true"]');
        if (control) {
          control.focus();
          return;
        }
      }
      root.querySelector<HTMLElement>("[data-record-heading]")?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [source]);

  const { actions } = source;
  return (
    <EditorUiContext.Provider value={ui}>
      <Layout.Root
        aria-label={`${title} editor`}
        ref={consumerRef ? [rootRef, consumerRef] : rootRef}
        className={cn("transition-[opacity,translate] duration-200 ease-out starting:translate-x-1 starting:opacity-0", className)}
        {...props}
        // Leaving a field saves it right away (autosave sessions); a consumer's onBlur still runs.
        onBlur={(event) => {
          onBlur?.(event);
          actions.flush?.();
        }}
      >
        {children}
      </Layout.Root>
      {dialog}
    </EditorUiContext.Provider>
  );
}

/**
 * Hosts editor parts outside the editor frame (e.g. a settings screen's
 * header): confirmations and focus restoration, without the editor layout.
 * With `saveShortcut`, ⌘S / Ctrl+S saves from anywhere on the page while it
 * is mounted (unless a closer handler already took the keystroke).
 */
export function Scope({ children, saveShortcut = false }: { children: ReactNode; saveShortcut?: boolean }) {
  const source = useEditorSource();
  const rootRef = useRef<HTMLElement | null>(null);
  const { ui, dialog } = useEditorUiController(rootRef);

  useEffect(() => {
    if (!saveShortcut) return;
    function saveFromKeyboard(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "s") return;
      // The screen's own handler (focus inside its panel) already took it.
      if (event.defaultPrevented) return;
      event.preventDefault();
      const view = source.view(source.store.get());
      // The source decides what a save during a save in flight means (run after it, or blocked with a reason).
      if (view.isDirty && !view.hasConflict) source.actions.save();
    }
    window.addEventListener("keydown", saveFromKeyboard);
    return () => window.removeEventListener("keydown", saveFromKeyboard);
  }, [saveShortcut, source]);

  return (
    <EditorUiContext.Provider value={ui}>
      <span className="contents" ref={rootRef}>
        {children}
      </span>
      {dialog}
    </EditorUiContext.Provider>
  );
}

/** The record header: the editor header bar, back and title on the left; save state, status and actions on the right. */
export function Header(props: ComponentPropsWithRef<typeof Layout.Header>) {
  return <Layout.Header {...props} />;
}

/** Duplicate/Delete row at the foot of the editor. */
export function Footer(props: ComponentPropsWithRef<typeof Layout.Footer>) {
  return <Layout.Footer {...props} />;
}

/** Left cluster of the header: back and title. */
export function Heading({ className, ...props }: ComponentPropsWithRef<"div">) {
  return <div className={cn("flex min-w-0 flex-1 items-center gap-2.5", className)} {...props} />;
}

/** Right cluster of the header: save state, status and actions. */
export function Actions({ className, ...props }: ComponentPropsWithRef<"div">) {
  return <div className={cn("flex shrink-0 flex-nowrap items-center gap-3", className)} {...props} />;
}

export function Back() {
  const { actions } = useEditorSource();
  return (
    <Tooltip content="Back to table">
      <BareIconButton aria-label="Back to table" onClick={actions.back}>
        <ArrowLeftIcon aria-hidden="true" size={16} />
      </BareIconButton>
    </Tooltip>
  );
}

/** The record title (h2). Focusable by script (tabIndex −1) so opening a record lands there. */
export function Title({ children, className, ...props }: ComponentPropsWithRef<"div">) {
  const title = useEditor(selectTitle);
  return (
    <div className={cn("min-w-0", className)} {...props}>
      <h2 className="m-0 min-w-0 truncate text-sm font-semibold text-cms-text outline-none" data-record-heading="" tabIndex={-1}>
        {title}
      </h2>
      {children}
    </div>
  );
}

/** Save state at the start of the header's right cluster. */
export function StatusLine({ className, ...props }: ComponentPropsWithRef<"div">) {
  return <div className={cn("flex min-w-0 shrink-0 items-center gap-x-2 whitespace-nowrap text-ui text-cms-muted", className)} {...props} />;
}

/**
 * Live save state (role=status): Saving… / Saved / Unsaved changes /
 * Couldn't save. A failed autosave offers Retry beside it. The label
 * fades in only when it settles (Saved, Couldn't save) — never on the
 * keystroke-driven Unsaved/Saving flips.
 */
export function SaveState() {
  const { actions } = useEditorSource();
  const editable = useEditor(selectEditable);
  const autosaves = useEditor(selectAutosaves);
  const state = useEditor(selectSaveState, sameSaveState);
  if (!editable) return null;
  const settles = state.kind === "saved" || state.kind === "failed" || state.kind === "invalid" || state.kind === "conflict";
  return (
    <>
      <p aria-live="polite" className="m-0 flex items-center gap-1.5" role="status">
        <SaveStateIcon kind={state.kind} />
        <span className={cn(settles && "transition-[opacity,translate] duration-150 ease-out starting:translate-y-0.5 starting:opacity-0")} key={state.kind}>
          {state.label}
        </span>
      </p>
      {autosaves && state.kind === "failed" && actions.retry ? (
        <button className={cn("rounded-cms-sm font-medium text-cms-text underline decoration-cms-muted underline-offset-2 hover:decoration-cms-text", focusRing)} onClick={actions.retry} type="button">
          Retry
        </button>
      ) : null}
    </>
  );
}

/** One 12px glyph per save state, in its status hue (Figma SettingsHeader › Save state). */
function SaveStateIcon({ kind }: { kind: ReturnType<typeof selectSaveState>["kind"] }) {
  if (kind === "saved") return <CheckIcon aria-hidden="true" className="shrink-0 text-cms-success" size={12} />;
  if (kind === "saving" || kind === "uploading") return <SpinnerGapIcon aria-hidden="true" className="shrink-0 text-cms-pending motion-safe:animate-spin" size={12} />;
  if (kind === "unsaved") return <RadioButtonIcon aria-hidden="true" className="shrink-0 text-cms-draft" size={12} />;
  return <WarningCircleIcon aria-hidden="true" className={cn("shrink-0", kind === "missing" ? "text-cms-draft" : "text-cms-danger")} size={12} />;
}

const selectLiveState = (view: RecordSessionView) => {
  if (!view.collection || !view.record || !hasPublishWorkflow(view.collection)) return null;
  const hasLive = Boolean(view.record.liveValues);
  const plan = planPublishActions(view.record.publishStatus, hasLive, view.differsFromLive);
  const canRevert = hasLive && view.differsFromLive;
  if (plan.effectiveStatus === "queued_to_publish") return { text: hasLive ? "Queued — the live site updates at the next publish" : "Queued — goes live at the next publish", canRevert };
  if (plan.effectiveStatus === "published") return { text: "Live site is up to date", canRevert: false };
  if (canRevert) return { text: "Draft changes — live site unchanged", canRevert };
  return { text: "Not on the live site", canRevert: false };
};
const sameLiveState = (a: ReturnType<typeof selectLiveState>, b: ReturnType<typeof selectLiveState>) => a?.text === b?.text && a?.canRevert === b?.canRevert;

export function Status() {
  const live = useEditor(selectLiveState, sameLiveState);
  const publishable = useEditor(selectPublishable);
  const status = useEditor(selectPublishStatus);
  const hasLive = useEditor(selectHasLive);
  if (!publishable || !status) return null;
  // Wide headers drop the live-site line. Screen readers get it beside the badge; sighted
  // users get it as the badge's tooltip, unless the live marker already explains (its own tooltip).
  if (!live) return <StatusPill live={hasLive} status={status} />;
  const badge = (
    <span className="inline-flex shrink-0 items-center">
      <StatusPill live={hasLive} status={status} />
      <span className="sr-only">, {live.text}</span>
    </span>
  );
  return showsLiveMarker(status, hasLive) ? badge : <Tooltip content={live.text}>{badge}</Tooltip>;
}

const actionLabels: Record<PublishActionKind, string> = {
  queue: "Queue to publish",
  unqueue: "Move to draft",
  unpublish: "Unpublish"
};

const selectHistoryRecord = (view: RecordSessionView) => view.record;
const selectHistoryBlock = (view: RecordSessionView) => {
  if (view.hasConflict) return "Reload the latest changes before restoring a version.";
  if (view.isSaving || view.uploadingField) return "Wait for your changes to finish saving before restoring.";
  if (view.isDirty) return "Save or discard your changes before restoring a version.";
  return null;
};

function History({ onClose }: { onClose: () => void }) {
  const record = useEditor(selectHistoryRecord);
  const collection = useEditor(selectCollection);
  const blocked = useEditor(selectHistoryBlock);
  const { actions } = useEditorSource();
  if (!record || !collection || !actions.onRestored) return null;
  return (
    <VersionHistoryDialog
      key={`${collection.id}/${record.id}/${record.modifiedAt}`}
      blocked={blocked}
      collection={collection}
      record={record}
      onClose={onClose}
      onRestored={actions.onRestored}
    />
  );
}

/**
 * Contextual publish actions (see `planPublishActions`): one primary action
 * only when there is something to publish, the rest in a menu, never a no-op.
 * Status changes are serialised behind any in-flight autosave.
 */
export function PublishActions({ children, more = [], enabled = true }: { children?: ReactNode; more?: CardMenuItem[]; enabled?: boolean }) {
  const { actions } = useEditorSource();
  const { info, openItemReview, running } = useSitePublishing();
  const canPublishItem = !info?.localSchedule && (info?.environments?.production?.version || info?.environments?.staging?.version);
  const collection = useEditor(selectCollection);
  const id = useEditor(selectRecordId);
  const title = useEditor(selectTitle);
  const modifiedAt = useEditor(selectModifiedAt);
  const saved = useEditor(selectSaveState, sameSaveState).kind === "saved";
  const { confirm } = useEditorUi();
  const publishable = useEditor(selectPublishable);
  const editable = useEditor(selectEditable);
  const hasConflict = useEditor(selectHasConflict);
  const status = useEditor(selectPublishStatus);
  const hasLive = useEditor(selectHasLive);
  const differs = useEditor(selectDiffersFromLive);
  const { restoreFocus } = useEditorUi();
  const [historyOpen, setHistoryOpen] = useState(false);
  // A ref, not disabled state: disabling the focused button would drop focus to <body>.
  const pending = useRef(false);
  const plan = enabled && publishable && editable && status ? planPublishActions(status, hasLive, differs) : null;
  const run = (kind: PublishActionKind) => {
    if (kind === "unpublish") {
      confirm("unpublish");
      return;
    }
    if (pending.current) return;
    pending.current = true;
    void Promise.resolve(actions.changeStatus(kind === "queue" ? "queued_to_publish" : "draft")).finally(() => {
      pending.current = false;
      // The control that was used may have been replaced (Queue → "…" menu).
      restoreFocus();
    });
  };
  const options: CardMenuItem[] = (plan?.secondary ?? []).map((kind) => ({
    label: actionLabels[kind], disabled: hasConflict, onSelect: () => run(kind)
  }));
  const stored = id !== UNSAVED_ID;
  if (canPublishItem && stored && plan && collection && id && (plan.effectiveStatus === "draft" || plan.effectiveStatus === "queued_to_publish")) {
    const subject = collection.settingsView === "pages" ? "this page" : collection.settingsView === "site" ? "site settings" : "this item";
    options.unshift({
      label: saved ? `Publish ${subject}…` : "Save before publishing",
      disabled: !saved || hasConflict || running !== null,
      onSelect: () => openItemReview({ collection, id, title, modifiedAt })
    });
  }
  if (plan && hasLive && differs && actions.revertToLive) {
    options.push({ label: "Revert to live version", disabled: hasConflict, onSelect: () => confirm("revert") });
  }
  if (actions.onRestored && stored && editable && collection && hasVersionHistory(collection)) {
    options.push({ label: "Version history", onSelect: () => setHistoryOpen(true) });
  }
  options.push(...more);
  return (
    <>
      {plan?.primary ? (
        <div className="contents" data-publish-actions="">
          <Button disabled={hasConflict} onClick={() => run("queue")} variant="primary">{actionLabels[plan.primary]}</Button>
        </div>
      ) : null}
      {children}
      {options.length > 0 ? (
        <div className="contents" data-publish-actions="">
          <CardMenu items={options} label="More actions" />
        </div>
      ) : null}
      {historyOpen && <History onClose={() => setHistoryOpen(false)} />}
    </>
  );
}

/** Explicit Save for sessions that do not autosave; a read-only notice for site-created records. */
export function SaveButton() {
  const { actions } = useEditorSource();
  // A pending or completed save should not drop keyboard focus to the document.
  // Once focus leaves, the inactive button is natively disabled and skipped again.
  const [focused, setFocused] = useState(false);
  const editable = useEditor(selectEditable);
  const publishable = useEditor(selectPublishable);
  const autosaves = useEditor(selectAutosaves);
  const busy = useEditor(selectBusy);
  const hasConflict = useEditor(selectHasConflict);
  const isDirty = useEditor(selectIsDirty);
  const isSaving = useEditor(selectIsSaving);
  if (!editable) {
    return (
      <Tooltip content={READ_ONLY_HINT} side="left">
        <span className="inline-flex items-center gap-1.5 text-ui text-cms-muted"><LockIcon aria-hidden="true" size={12} />Read-only<span className="sr-only">{READ_ONLY_HINT}</span></span>
      </Tooltip>
    );
  }
  if (autosaves) return null;
  return (
    <Tooltip content="Save changes (⌘S / Ctrl+S)">
      <Button
        disabled={busy || hasConflict || !isDirty}
        focusableWhenDisabled={focused}
        onBlur={() => setFocused(false)}
        onClick={actions.save}
        onFocus={() => setFocused(true)}
        variant={publishable ? "normal" : "primary"}
      >
        {isSaving ? "Saving…" : "Save"}
      </Button>
    </Tooltip>
  );
}

/**
 * Save failures and refused status changes as persistent toasts in the
 * corner, never a banner that pushes the form down. Each stays until its
 * issue clears (a retry lands, the field is fixed, a reload) or it is
 * dismissed. Dismissing a refused status change clears it; dismissing a save
 * failure only hides the toast, and the header still says what is true.
 */
export function IssueToasts() {
  return (
    <>
      <SaveIssueToast />
      <StatusIssueToast />
    </>
  );
}

/**
 * Mirrors `options` as one persistent toast: pushed when it appears, updated
 * when it changes, closed when it goes (or the editor unmounts). After the
 * person dismisses it, the same `key` doesn't bring it back, even when the issue
 * clears for a moment (a save issue clears while each automatic retry is in flight).
 * With `newAfterClear`, an issue that clears and comes back is a new one: a
 * refusal dismissed (which clears it) and refused again is shown again.
 */
function usePersistentToast(options: ToastOptions | null, key: string | null, { newAfterClear = false }: { newAfterClear?: boolean } = {}) {
  const toast = useToast();
  const id = useRef<string | null>(null);
  const dismissedKey = useRef<string | null>(null);
  useEffect(() => {
    // Base UI's toast manager flushes synchronously, which React rejects inside an effect body.
    const timer = window.setTimeout(() => {
      if (!options || key === null) {
        if (newAfterClear) dismissedKey.current = null;
        const current = id.current;
        id.current = null;
        if (current) toast.dismiss(current);
        return;
      }
      if (dismissedKey.current === key) return;
      dismissedKey.current = null;
      const entry: { id: string | null } = { id: null };
      const withClose: ToastOptions = {
        ...options,
        onClose: () => {
          // Closed by the person (not because the issue cleared): remember it.
          if (!entry.id || id.current !== entry.id) return;
          id.current = null;
          dismissedKey.current = key;
          options.onClose?.();
        }
      };
      if (id.current) {
        entry.id = id.current;
        toast.update(id.current, withClose);
      } else {
        entry.id = id.current = toast.push(withClose);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [key, newAfterClear, options, toast]);
  useEffect(
    () => () => {
      const current = id.current;
      id.current = null;
      if (current) window.setTimeout(() => toast.dismiss(current), 0);
    },
    [toast]
  );
}

function SaveIssueToast() {
  const { actions } = useEditorSource();
  const { confirm, showErrorField } = useEditorUi();
  const saveIssue = useEditor(selectSaveIssue);
  const hasConflict = useEditor(selectHasConflict);
  const autosaves = useEditor(selectAutosaves);
  const issueKind = useEditor(selectSaveIssueKind);
  const collection = useEditor(selectCollection);
  const fieldCount = useEditor(selectFieldErrorCount);
  const state = useEditor(selectSaveState, sameSaveState);
  const kind = hasConflict ? "conflict" : issueKind;
  const canSaveAsNew = kind === "missing" && Boolean(actions.saveAsNew) && Boolean(collection && canCreate(collection));
  const options = useMemo<ToastOptions | null>(() => {
    if (!saveIssue) return null;
    const action =
      kind === "conflict" && actions.reload
        ? { label: "Reload latest", onClick: () => confirm("reload") }
        : kind === "invalid" && fieldCount > 0
          ? { label: "Show field", onClick: showErrorField }
          : canSaveAsNew
            ? { label: "Save as new item", onClick: () => void actions.saveAsNew?.() }
            : kind !== "invalid" && kind !== "missing" && autosaves && actions.retry
              ? { label: "Retry", onClick: () => actions.retry?.() }
              : null;
    return {
      tone: kind === "missing" ? "warning" : "error",
      emphasis: "tinted",
      title: state.label,
      description: describeSaveIssue(kind, saveIssue, autosaves),
      actions: action ? [action] : undefined
    };
  }, [actions, autosaves, canSaveAsNew, confirm, fieldCount, kind, saveIssue, showErrorField, state.label]);
  // Stays through automatic retries; goes once a save lands or the edits are reloaded.
  usePersistentToast(options, saveIssue ? `${kind}:${saveIssue}` : null);
  return null;
}

function StatusIssueToast() {
  const { actions } = useEditorSource();
  const { restoreFocus, showErrorField } = useEditorUi();
  const issue = useEditor(selectStatusIssue);
  const collection = useEditor(selectCollection);
  const options = useMemo<ToastOptions | null>(() => {
    if (!issue) return null;
    const labelOf = (key: string) => collection?.fields.find((field) => field.key === key)?.label ?? key;
    const { title, reason } = statusIssueParts(issue, labelOf);
    return {
      tone: "error",
      emphasis: "tinted",
      title,
      description: `${reason} The content is saved.`,
      actions: issue.fields.length > 0 ? [{ label: "Show field", onClick: showErrorField }] : undefined,
      onClose: () => {
        actions.dismissStatusIssue?.();
        restoreFocus();
      }
    };
  }, [actions, collection, issue, restoreFocus, showErrorField]);
  // Dismissing clears the issue, so the next refusal, however alike, is shown.
  usePersistentToast(options, issue ? JSON.stringify(issue) : null, { newAfterClear: true });
  return null;
}

// Re-renders only when its own props change; each slot below hands it a
// per-field record view, so a keystroke re-renders the edited field alone.
const MemoFieldControl = memo(FieldControl);

/**
 * The editable fields, grouped by task. Subscribes only to the field list and
 * the status-issue field; each field subscribes to its own value.
 */
export function Fields() {
  const collection = useEditor(selectCollection);
  const hasRecord = useEditor(selectHasRecord);
  const savedOrderStatus = useEditor(selectProviderOrderStatus);
  const refundSummary = useEditor(selectRefundSummary);
  const delivery = useEditor(selectDelivery);
  const testPayment = useEditor(selectTestPayment);
  const issue = useEditor(selectStatusIssue);
  const fieldErrors = useEditor(selectFieldErrors);
  const editorFields = useMemo(
    () => collection ? orderEditorFields(collection.id, collection.fields, savedOrderStatus, refundSummary, delivery, testPayment)
      .filter(({ key }) => collection.id !== "articles" || key !== "previousSlugs") : [],
    [collection, savedOrderStatus, refundSummary, delivery, testPayment]
  );
  if (!collection || !hasRecord) return null;
  const editable = isEditable(collection);
  // Every field a refused status change or refused save named shows its reason inline until edited.
  const errors = new Map<string, string>();
  for (const item of issue?.fields ?? []) errors.set(item.field, item.message);
  for (const item of fieldErrors) errors.set(item.field, item.message);
  return (
    <>
      {testPayment ? <TestPayment fields={collection.fields} /> : null}
      {groupEditorFields(editorFields, editable).map((group) => (
        <EditorSection key={group.title} level={3} title={group.title}>
          {group.fields.map((field) => (
            <FieldSlot editable={editable} error={errors.get(field.key)} field={field} fields={collection.fields} key={field.key} />
          ))}
        </EditorSection>
      ))}
    </>
  );
}

/** First in a test order, so nobody reads the rest as a real sale. */
function TestPayment({ fields }: { fields: readonly CmsField[] }) {
  const values = useEditor(selectSavedValues);
  if (!values) return null;
  const status = selectOptionLabel(fields.find(({ key }) => key === "paymentStatus"), values.paymentStatus);
  return (
    <PaymentDetails
      amount={formatCellMoney(values.total, values.currency)}
      customer={String(values.customerName || values.customerEmail || "")}
      level={3}
      note="Paid in test mode. No money was taken."
      reference={String(values.paymentAttemptId ?? "")}
      started={String(values.placedAt ?? "")}
      status={<StatusBadge label={`Test · ${status}`} tone="neutral" />}
    />
  );
}

/** "It matches the live site again. 4 other fields still have changes." */
function resetSummary(otherChanges: number): string {
  const others = otherChanges === 0 ? "No other fields have changes." : otherChanges === 1 ? "1 other field still has changes." : `${otherChanges} other fields still have changes.`;
  return `It matches the live site again. ${others}`;
}

/**
 * Resets one field to its live value and confirms it with a toast that can
 * undo it. The toast goes as soon as the field holds anything else or the item
 * closes, so its message stays true.
 */
function useFieldReset(field: CmsField, recordId: string | null, value: CmsRecordValue | undefined, changed: boolean): () => void {
  const { actions } = useEditorSource();
  const toast = useToast();
  const shown = useRef<string | null>(null);
  const held = comparableValue(field, value);
  useEffect(() => {
    if (changed) return;
    return () => {
      const id = shown.current;
      shown.current = null;
      // Base UI's toast manager flushes synchronously, which React rejects inside an effect body.
      if (id) window.setTimeout(() => toast.dismiss(id), 0);
    };
  }, [changed, held, recordId, toast]);
  return useCallback(() => {
    const reset = actions.resetField?.(field.key);
    if (!reset) return;
    shown.current = toast.push({
      tone: "success", title: `${field.label} reset`, description: resetSummary(reset.otherChanges), duration: 10_000,
      actions: [{ label: "Undo", onClick: reset.undo }]
    });
  }, [actions, field.key, field.label, toast]);
}

function FieldSlot({ editable, error, field, fields }: { editable: boolean; error?: string; field: CmsField; fields: readonly CmsField[] }) {
  const { actions } = useEditorSource();
  const key = field.key;
  const recordId = useEditor(selectRecordId);
  const collectionId = useEditor(selectCollectionId);
  const value = useEditor(useCallback((view: RecordSessionView) => view.record?.values[key], [key]));
  const liveValue = useEditor(useCallback((view: RecordSessionView) => view.record?.liveValues?.[key], [key]));
  const inventoryHelp = useEditor(useCallback((view: RecordSessionView) =>
    key === "inventory" && view.collection?.id === "products" && view.record ? inventoryGuidance(view.record, view.lastSaved) : undefined, [key]));
  const slugSaved = useEditor(useCallback((view: RecordSessionView) => key === "slug" && !view.hasConflict &&
    view.lastSaved?.values.slug === view.record?.values.slug, [key]));
  const linkedRedirect = useEditor(useCallback((view: RecordSessionView) =>
    isManagedPath(view.collection?.id, view.record?.values.ruleId, key), [key]));
  const uploading = useEditor(useCallback((view: RecordSessionView) => (view.uploadingField === key ? key : null), [key]));
  const slugFromTitle = useEditor(
    useCallback(
      (view: RecordSessionView) => field.type === "slug" && editable && Boolean(view.collection && view.record && isSlugLinked(view.collection, view.record, slugInUse(view, key))),
      [editable, field.type, key]
    )
  );
  // Records pointing at this (slug) field's saved value: it can't change while they do.
  const references = useEditor(
    useCallback((view: RecordSessionView) => (field.type === "slug" && view.collection && referencedValueFields(view.collection.id).includes(key) && view.referenceUses?.length ? view.referenceUses : null), [field.type, key])
  );
  const isContentItem = useEditor(selectIsContentItem);
  // A slug other items point at is locked, so it is read-only here like any other.
  const resettable = isContentItem && editable && !isReadOnlyField(field) && !references?.length && Boolean(actions.resetField);
  const changed = useEditor(useCallback((view: RecordSessionView) => resettable && view.record !== null && fieldDiffersFromLive(view.record, field), [field, resettable]));
  const reset = useFieldReset(field, recordId, value, changed);
  const label = useMemo(() => (isContentItem ? <FieldLabel field={field} onReset={changed ? reset : undefined} /> : undefined), [changed, field, isContentItem, reset]);
  if (!recordId) return null;
  const control = (
    <MemoFieldControl
      collectionId={collectionId ?? undefined}
      error={error}
      field={field}
      fields={fields}
      label={label}
      onAssetUpload={actions.uploadAsset}
      onGalleryItemUpload={actions.uploadGalleryItem}
      onGalleryUpload={actions.uploadGallery}
      onUpdateValue={actions.updateValue}
      liveValue={liveValue}
      inventoryHelp={inventoryHelp}
      linkedRedirect={linkedRedirect}
      slugSaved={slugSaved}
      readOnly={!editable}
      recordId={recordId}
      references={references ?? undefined}
      slugFromTitle={slugFromTitle}
      uploadingField={uploading}
      value={value}
    />
  );
  if (editable && !field.readOnly && !references?.length && collectionId === "articles" && key === "slug" && fields.some((item) => item.key === "previousSlugs")) {
    return <>{control}<ArticleRedirectSlot /></>;
  }
  return field.type === "reference" || field.type === "object"
    ? <div className="min-w-0" data-reference-field={field.key} tabIndex={-1}>{control}</div>
    : control;
}

function ArticleRedirectSlot() {
  const { actions } = useEditorSource();
  const history = useEditor((view) => view.record?.values.previousSlugs);
  const current = useEditor((view) => view.record?.liveValues?.slug);
  const next = useEditor((view) => view.record?.values.slug);
  return <ArticleRedirect current={current} next={next} history={history} onChange={(value) => actions.updateValue("previousSlugs", value)} />;
}

/** System metadata: publish status, timestamps, id. */
export function Details() {
  const publishable = useEditor(selectPublishable);
  const status = useEditor(selectPublishStatus);
  const createdAt = useEditor(selectCreatedAt);
  const modifiedAt = useEditor(selectModifiedAt);
  const id = useEditor(selectRecordId);
  const hasLive = useEditor(selectHasLive);
  return (
    <EditorSection level={3} title="Item details">
      <DetailList>
        {publishable && status ? <DetailRow label="Publish status"><StatusPill live={hasLive} status={status} /></DetailRow> : null}
        <DetailRow label="Created"><span className="tabular-nums">{formatDateTime(createdAt)}</span></DetailRow>
        <DetailRow label="Modified"><span className="tabular-nums">{formatDateTime(modifiedAt)}</span></DetailRow>
        <DetailRow label="Item ID"><code className="break-all font-mono">{id}</code></DetailRow>
      </DetailList>
    </EditorSection>
  );
}

/** Incoming records, kept immediately above system metadata in the default layout. */
export function Relations() {
  const { actions } = useEditorSource();
  const collectionId = useEditor(selectCollectionId);
  const recordId = useEditor(selectRecordId);
  const uses = useEditor(selectReferenceUses);
  if (!collectionId || !recordId) return null;
  return <RecordRelations collectionId={collectionId} onOpen={actions.openReference} recordId={recordId} uses={uses} />;
}

export function Content({ children }: { children?: ReactNode }) {
  const body = children ?? (
    <>
      <Fields />
      <Relations />
      <Details />
      <Footer className="empty:hidden" edge="none">
        <Duplicate />
        <Discard />
        <Delete />
      </Footer>
    </>
  );

  return <Layout.Body>{body}</Layout.Body>;
}

export function Duplicate() {
  const { actions } = useEditorSource();
  const collection = useEditor(selectCollection);
  const busy = useEditor(selectBusy);
  if (!collection || !isEditable(collection) || !canCreate(collection)) return null;
  return <Button disabled={busy} onClick={actions.duplicate}><CopyIcon aria-hidden="true" size={13} />Duplicate</Button>;
}

/** Explicit-save sessions only: an autosaved record has nothing to discard. */
export function Discard() {
  const { actions } = useEditorSource();
  const { confirm } = useEditorUi();
  const editable = useEditor(selectEditable);
  const autosaves = useEditor(selectAutosaves);
  const isDirty = useEditor(selectIsDirty);
  const busy = useEditor(selectBusy);
  if (!editable || autosaves || !isDirty || !actions.discard) return null;
  return <Button disabled={busy} onClick={() => confirm("discard")}><ArrowCounterClockwiseIcon aria-hidden="true" size={13} />Discard changes</Button>;
}

export function Delete() {
  const { confirm } = useEditorUi();
  const busy = useEditor(selectBusy);
  const deletable = useEditor(selectCanDelete);
  if (!deletable) return null;
  return <Button className="ml-auto" variant="danger-subtle" disabled={busy} onClick={() => confirm("delete")}><TrashIcon aria-hidden="true" size={13} />Delete</Button>;
}

const selectLoadError = (view: RecordSessionView) => view.loadError;

/**
 * Placeholder while the workspace fetches the selected record. A failed fetch
 * says so, with Retry, instead of loading forever; Back stays available.
 */
export function Loading() {
  const { guard } = useNavigationGuard();
  const { session } = useWorkspaceActions();
  const loadError = useRecordSession(selectLoadError);
  return (
    <div aria-busy={loadError ? undefined : "true"} className="flex min-h-0 min-w-0 flex-1 flex-col bg-cms-bg">
      <Layout.Header>
        <Tooltip content="Back to table">
          <BareIconButton aria-label="Back to table" onClick={() => guard(() => session.select(null))}>
            <ArrowLeftIcon aria-hidden="true" size={15} />
          </BareIconButton>
        </Tooltip>
      </Layout.Header>
      <div className="grid flex-1 place-items-center p-8 text-center">
        {loadError ? (
          <div className="grid justify-items-center gap-3" role="alert">
            <p className="m-0 text-ui text-cms-text">This record could not be loaded. {loadError}</p>
            <div className="flex gap-2">
              <Button onClick={session.retryLoad}>Retry</Button>
              <Button onClick={() => guard(() => session.select(null))}>Back to table</Button>
            </div>
          </div>
        ) : (
          <p className="m-0 text-ui text-cms-subtle" role="status">Loading record…</p>
        )}
      </div>
    </div>
  );
}

/** The default arrangement of the parts. */
export function DefaultLayout() {
  return (
    <Root>
      <Header>
        <Heading>
          <Back />
          <Title />
        </Heading>
        <Actions>
          <StatusLine>
            <SaveState />
          </StatusLine>
          <Status />
          <PublishActions><SaveButton /></PublishActions>
        </Actions>
      </Header>
      <IssueToasts />
      <Content />
    </Root>
  );
}

export { useLocalSource } from "./local-source";
