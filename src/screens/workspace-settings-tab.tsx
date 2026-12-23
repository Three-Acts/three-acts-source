import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { LockIcon } from "@phosphor-icons/react";
import { checkLogo, type WorkspaceView } from "@three-acts/authoring/agency";
import type { AgencyClient } from "../cms/agency-client";
import { workspaceTabPath } from "../cms/workspace-paths";
import { Avatar, Button, ConfirmDialog, FormField, Input } from "../components/atoms";
import { EditorSection } from "../components/editor/editor-section";
import {
  EmptyState,
  LOGO_REJECTED,
  LOGO_RULE,
  RETRY_COPY,
  SettingsSkeleton,
  PageHeader,
  WORKSPACE_SETTINGS_FIELDS,
  addressDescription,
  addressTakenMessage,
  changeAddressCopy,
  changedWorkspaceFields,
  deleteWorkspaceSummary,
  fieldsNeedFixing,
  refusalMessage,
  settingsSectionClass,
  useActionToasts,
  validateWorkspaceSettings,
  workspaceDiscardCopy,
  workspaceSavedCopy,
  workspaceSettingsDraft,
  workspaceSettingsPatch,
  type LeaveGuard,
  type Navigate,
  type WorkspaceSettingsDraft,
  type WorkspaceSettingsErrors
} from "../components/dashboard";
import { fieldRefusal } from "../components/dashboard/dialog-errors";
import type { DirectoryWorkspace } from "./workspaces-dashboard";
import { useAfterSave } from "../hooks/use-after-save";

type WorkspaceSettingsTabProps = {
  agency: AgencyClient;
  /** Undefined while the directory loads. */
  workspace: DirectoryWorkspace | undefined;
  /** The directory couldn't load. */
  failed: boolean;
  onRetry: () => void;
  navigate: Navigate;
  /** Asks before the dashboard leaves the tab while there are unsaved changes. */
  onLeaveGuard: (guard: LeaveGuard | null) => void;
  /** Puts what the server saved into the directory. */
  onSaved: (view: WorkspaceView) => void;
  /** Opens the same delete confirmation as the Workspaces page. */
  onDelete: (workspace: DirectoryWorkspace) => void;
};

const SKELETON_SECTIONS = [
  { title: "General", fields: ["w-140", "w-140"] },
  { title: "Logo", fields: ["w-100"] },
  { title: "Danger zone", fields: ["w-full"] }
];
const SAVE_FAILED = "Settings couldn’t be saved";
const field = "mb-0 w-140 max-w-full";

/**
 * A client workspace's name, address and logo, then the danger zone.
 * Workspace admins edit and save; editors see the same values locked.
 * Changing the address asks first, because links people saved stop working.
 * A logo uploads as soon as it's chosen, apart from Save.
 */
export function WorkspaceSettingsTab({ agency, failed: directoryFailed, navigate, onDelete, onLeaveGuard, onRetry, onSaved, workspace }: WorkspaceSettingsTabProps) {
  const formId = useId();
  const { toast, settled, failure, failed } = useActionToasts(String(workspace?.capabilities.editSettings));
  // Undefined until the first edit: the form shows what's saved.
  const [edited, setEdited] = useState<WorkspaceSettingsDraft>();
  const [errors, setErrors] = useState<WorkspaceSettingsErrors>({});
  const [saving, setSaving] = useState(false);
  const [confirmAddress, setConfirmAddress] = useState(false);
  const [leaving, setLeaving] = useState<() => void>();
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const canEdit = Boolean(workspace?.capabilities.editSettings);
  if (!canEdit && confirmAddress) setConfirmAddress(false);

  const draft = edited ?? (workspace ? workspaceSettingsDraft(workspace) : undefined);
  const changed = draft && workspace ? changedWorkspaceFields(draft, workspace) : [];
  const dirty = changed.length > 0;

  // A save on its way can't be discarded: leaving waits for it, then asks only if something is still unsaved.
  const askToLeave = useAfterSave(saving, (proceed) => {
    if (dirty) setLeaving(() => proceed);
    else proceed();
  });

  // Leaving with unsaved changes asks first: another tab here, signing out, or closing the page.
  useEffect(() => {
    if (!dirty) return;
    onLeaveGuard((proceed) => {
      askToLeave(proceed);
      return true;
    });
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      onLeaveGuard(null);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [dirty, onLeaveGuard, askToLeave]);

  function edit(patch: Partial<WorkspaceSettingsDraft>, clears: keyof WorkspaceSettingsErrors) {
    if (!draft) return;
    setEdited({ ...draft, ...patch });
    if (errors[clears]) {
      setErrors((current) => {
        const next = { ...current };
        delete next[clears];
        return next;
      });
    }
  }

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (!canEdit || !draft) return;
    const found = validateWorkspaceSettings(draft);
    setErrors(found);
    if (Object.keys(found).length) return;
    if (changed.includes("slug")) setConfirmAddress(true);
    else void save();
  }

  async function save() {
    if (!canEdit || !workspace || !draft) return;
    const slugChanged = changed.includes("slug");
    setSaving(true);
    try {
      const saved = await agency.updateWorkspace(workspace.key, workspaceSettingsPatch(draft, changed));
      settled(SAVE_FAILED);
      // Nothing is left to lose, so the move to the new address needn't ask.
      onLeaveGuard(null);
      onSaved(saved);
      setEdited(undefined);
      if (slugChanged) navigate(workspaceTabPath(saved.slug, "settings"), { replace: true });
      toast.push({ tone: "success", ...workspaceSavedCopy(saved.name, saved.slug, slugChanged), duration: 5000 });
    } catch (error) {
      const refusal = fieldRefusal(error);
      if (refusal && (WORKSPACE_SETTINGS_FIELDS as readonly string[]).includes(refusal.field)) {
        setErrors({ [refusal.field]: refusal.code === "address_taken" ? addressTakenMessage(draft.slug.trim()) : refusal.message });
      } else {
        failed(SAVE_FAILED, error, () => void save(), "Check your connection and try again. Your changes are still here.");
      }
    } finally {
      setSaving(false);
    }
  }

  function logoRejected() {
    toast.push({
      tone: "error",
      emphasis: "tinted",
      ...LOGO_REJECTED,
      actions: [{ label: "Choose another", onClick: () => fileInput.current?.click() }]
    });
  }

  async function uploadLogo(file: File) {
    if (!workspace) return;
    // The server checks again; this saves an upload that can't succeed.
    try {
      checkLogo(file.type, new Uint8Array(await file.arrayBuffer()));
    } catch {
      return logoRejected();
    }
    const title = "The logo couldn’t be uploaded";
    setUploading(true);
    try {
      onSaved(await agency.uploadWorkspaceLogo(workspace.key, file));
      settled(title);
      toast.push({ tone: "success", title: "Logo updated", description: "It shows on the workspace card and at the top of each tab.", duration: 5000 });
    } catch (error) {
      if (refusalMessage(error)) logoRejected();
      else failure(title, () => void uploadLogo(file), RETRY_COPY);
    } finally {
      setUploading(false);
    }
  }

  async function removeLogo() {
    if (!workspace) return;
    const title = "The logo couldn’t be removed";
    setUploading(true);
    try {
      onSaved(await agency.updateWorkspace(workspace.key, { logoUrl: null }));
      settled(title);
      toast.push({ tone: "success", title: "Logo removed", description: "Initials show in its place.", duration: 5000 });
    } catch (error) {
      failed(title, error, () => void removeLogo());
    } finally {
      setUploading(false);
    }
  }

  const errorCount = Object.keys(errors).length;
  const status = !workspace ? ""
    : !canEdit ? "Only workspace admins can change these settings"
    : saving ? ""
    : errorCount ? fieldsNeedFixing(errorCount)
    : dirty ? "Unsaved changes"
    : "";
  const lockIcon = canEdit ? undefined : <LockIcon aria-hidden="true" className="shrink-0 text-cms-subtle" size={12} />;
  const busy = saving || uploading;

  return (
    <>
      <PageHeader
        actions={(canEdit || !workspace) && !directoryFailed ? (
          <Button disabled={!dirty || busy} form={formId} type="submit" variant="primary">{saving ? "Saving…" : "Save changes"}</Button>
        ) : null}
        description={workspace?.name}
        kind="tab"
        mark={directoryFailed ? undefined : { name: workspace?.name, src: workspace?.logoUrl }}
        status={directoryFailed ? undefined : status}
        title="Settings"
      />

      {directoryFailed ? (
        <EmptyState action={<Button onClick={onRetry}>Try again</Button>} description="Check your connection and try again. Nothing you’ve saved is affected." icon="warning-circle" title="Settings couldn’t load" />
      ) : !workspace || !draft ? (
        <SettingsSkeleton sections={SKELETON_SECTIONS} />
      ) : (
        <form aria-busy={saving || undefined} aria-label={`${workspace.name} settings`} className="flex flex-col" id={formId} noValidate onSubmit={submit}>
          <EditorSection className={settingsSectionClass} title="General">
            <div className="flex flex-col gap-4">
              <FormField className={field} error={errors.name} label="Workspace name" required>
                <Input
                  className={canEdit ? undefined : "text-cms-muted"}
                  disabled={saving}
                  onChange={(event) => edit({ name: event.target.value }, "name")}
                  readOnly={!canEdit}
                  required
                  trailing={lockIcon}
                  value={draft.name}
                />
              </FormField>
              <FormField className={field} description={errors.slug ? undefined : addressDescription(draft.slug, workspace.slug)} error={errors.slug} label="Workspace address" required>
                <Input
                  autoComplete="off"
                  className={canEdit ? undefined : "text-cms-muted"}
                  disabled={saving}
                  onChange={(event) => edit({ slug: event.target.value.toLowerCase() }, "slug")}
                  readOnly={!canEdit}
                  required
                  spellCheck={false}
                  trailing={lockIcon}
                  value={draft.slug}
                />
              </FormField>
            </div>
          </EditorSection>
          <EditorSection className={settingsSectionClass} title="Logo">
            <div className="flex w-140 max-w-full items-center gap-3">
              <Avatar name={workspace.name} shape="workspace" size="lg" src={workspace.logoUrl} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-ui">
                <span className="truncate font-medium text-cms-text">{workspace.logoUrl ? "Logo" : "No logo yet"}</span>
                <span className="text-cms-subtle">{workspace.logoUrl ? `${LOGO_RULE} Shows on the workspace card and at the top of each tab.` : `${LOGO_RULE} Initials show until you add one.`}</span>
              </span>
              {canEdit ? (
                <span className="flex shrink-0 items-center gap-1">
                  {workspace.logoUrl ? <Button disabled={busy} onClick={() => void removeLogo()} variant="ghost">Remove</Button> : null}
                  <Button disabled={busy} onClick={() => fileInput.current?.click()}>
                    {uploading ? "Uploading…" : workspace.logoUrl ? "Replace logo" : "Upload logo"}
                  </Button>
                  <input
                    accept="image/png,image/svg+xml"
                    aria-hidden="true"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      // Clear it, so choosing the same file again still uploads.
                      event.target.value = "";
                      if (file) void uploadLogo(file);
                    }}
                    ref={fileInput}
                    tabIndex={-1}
                    type="file"
                  />
                </span>
              ) : null}
            </div>
          </EditorSection>
          {workspace.capabilities.delete ? (
            <EditorSection className={settingsSectionClass} title="Danger zone">
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-cms-lg border border-cms-danger-line px-4 py-3.5">
                <span className="flex min-w-0 flex-col gap-0.5 text-ui">
                  <span className="font-medium text-cms-text">Delete workspace</span>
                  <span className="text-cms-subtle">{deleteWorkspaceSummary(workspace.sites.length, workspace.archivedSites?.length)}</span>
                </span>
                <Button disabled={busy} onClick={() => onDelete(workspace)} variant="danger-subtle">Delete workspace…</Button>
              </div>
            </EditorSection>
          ) : null}
        </form>
      )}

      {workspace && draft ? (
        <ConfirmDialog
          confirmLabel="Change address"
          confirmVariant="primary"
          description={changeAddressCopy(workspace.slug, draft.slug.trim())}
          onConfirm={() => void save()}
          onOpenChange={(open) => !open && setConfirmAddress(false)}
          open={confirmAddress}
          title="Change the workspace address?"
        />
      ) : null}
      <ConfirmDialog
        cancelLabel="Keep editing"
        confirmLabel="Discard changes"
        description={workspaceDiscardCopy(changed)}
        onConfirm={() => {
          const proceed = leaving;
          setLeaving(undefined);
          // The changes are gone, so a failed save of them no longer matters.
          settled(SAVE_FAILED);
          onLeaveGuard(null);
          proceed?.();
        }}
        onOpenChange={(open) => !open && setLeaving(undefined)}
        open={Boolean(leaving)}
        title="Discard unsaved changes?"
      />
    </>
  );
}
