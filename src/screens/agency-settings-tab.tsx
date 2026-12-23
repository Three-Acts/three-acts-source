import { useEffect, useId, useState, type FormEvent } from "react";
import { LockIcon } from "@phosphor-icons/react";
import type { AgencySettingsView, MeView, PersonSummary } from "@three-acts/authoring/agency";
import type { AgencyClient } from "../cms/agency-client";
import { Avatar, Button, ConfirmDialog, FormField, Input, Modal, Select } from "../components/atoms";
import { TagInput, Toggle } from "../components/atoms/editor";
import { EditorSection } from "../components/editor/editor-section";
import {
  EmptyState,
  KEPT_COPY,
  SETTINGS_FIELDS,
  SettingsSkeleton,
  PageHeader,
  changedFields,
  discardCopy,
  fieldsNeedFixing,
  settingsDraft,
  settingsPatch,
  settingsSectionClass,
  useActionToasts,
  useDialog,
  validateSettings,
  type LeaveGuard,
  type SettingsDraft,
  type SettingsErrors
} from "../components/dashboard";
import { fieldRefusal } from "../components/dashboard/dialog-errors";
import { DialogFooter, DialogForm } from "../components/dashboard/dialog-form";
import { useDialogForm } from "../components/dashboard/use-dialog-form";
import { useAfterSave } from "../hooks/use-after-save";

type SettingsState = { status: "loading" } | { status: "error" } | { status: "ready"; saved: AgencySettingsView; draft: SettingsDraft };

type AgencySettingsTabProps = {
  agency: AgencyClient;
  me: MeView;
  /** Asks before the dashboard leaves the tab while there are unsaved changes. */
  onLeaveGuard: (guard: LeaveGuard | null) => void;
};

const section = settingsSectionClass;
const field = "mb-0 w-140 max-w-full";

/**
 * The agency's own settings: name and reply-to email, who can join the team
 * and whether clients invite people, then ownership. Owners and admins edit
 * and save; editors see the same values locked.
 */
export default function AgencySettingsTab({ agency, me, onLeaveGuard }: AgencySettingsTabProps) {
  const formId = useId();
  const { toast, settled, failed } = useActionToasts(JSON.stringify(me.capabilities));
  const [state, setState] = useState<SettingsState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [errors, setErrors] = useState<SettingsErrors>({});
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState<() => void>();
  const transfer = useDialog(me.capabilities.transferOwnership);
  const canEdit = me.capabilities.editSettings;

  useEffect(() => {
    let current = true;
    agency.settings().then(
      (saved) => current && setState((previous) => previous.status === "ready"
        ? { ...previous, saved: { ...previous.saved, owner: saved.owner, transferCandidates: saved.transferCandidates } }
        : { status: "ready", saved, draft: settingsDraft(saved) }),
      () => current && setState((previous) => previous.status === "ready" ? previous : { status: "error" })
    );
    return () => {
      current = false;
    };
  }, [agency, attempt, me.capabilities.transferOwnership]);

  const ready = state.status === "ready" ? state : undefined;
  const changed = ready ? changedFields(ready.draft, ready.saved) : [];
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

  function edit(patch: Partial<SettingsDraft>, clears?: keyof SettingsErrors) {
    setState((current) => current.status === "ready" ? { ...current, draft: { ...current.draft, ...patch } } : current);
    if (clears && errors[clears]) {
      setErrors((current) => {
        const next = { ...current };
        delete next[clears];
        return next;
      });
    }
  }

  async function save() {
    if (!ready || !canEdit) return;
    const found = validateSettings(ready.draft);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      const saved = await agency.updateSettings(settingsPatch(ready.draft, changed));
      settled("Settings couldn’t be saved");
      setState({ status: "ready", saved, draft: settingsDraft(saved) });
      toast.push({ tone: "success", title: "Settings saved", duration: 4000 });
    } catch (error) {
      const refusal = fieldRefusal(error);
      if (refusal && (SETTINGS_FIELDS as readonly string[]).includes(refusal.field)) setErrors({ [refusal.field]: refusal.message });
      else failed("Settings couldn’t be saved", error, () => void save(), "Check your connection and try again. Your changes are still here.");
    } finally {
      setSaving(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void save();
  }

  const errorCount = Object.keys(errors).length;
  const status = !canEdit ? "Only admins can change these settings"
    : saving ? ""
    : errorCount ? fieldsNeedFixing(errorCount)
    : dirty ? "Unsaved changes"
    : "";
  const locked = !canEdit || saving;
  const lockIcon = canEdit ? undefined : <LockIcon aria-hidden="true" className="shrink-0 text-cms-subtle" size={12} />;
  const isOwner = me.capabilities.transferOwnership && Boolean(ready?.saved.transferCandidates);

  return (
    <>
      <PageHeader
        actions={canEdit && state.status !== "error" ? (
          <Button disabled={!dirty || saving} form={formId} type="submit" variant="primary">{saving ? "Saving…" : "Save changes"}</Button>
        ) : null}
        description={ready?.saved.name ?? me.agency.name}
        kind="tab"
        status={state.status === "error" ? undefined : status}
        title="Settings"
      />

      {state.status === "error" ? (
        <EmptyState
          action={<Button onClick={() => {
            setState({ status: "loading" });
            setAttempt((count) => count + 1);
          }}>Try again</Button>}
          description="Check your connection and try again. Nothing you’ve saved is affected."
          icon="warning-circle"
          title="Settings couldn’t load"
        />
      ) : !ready ? (
        <SettingsSkeleton />
      ) : (
        <form aria-busy={saving || undefined} aria-label="Agency settings" className="flex flex-col" id={formId} noValidate onSubmit={submit}>
          <EditorSection className={section} title="General">
            <div className="flex flex-col gap-4">
              <FormField className={field} error={errors.name} label="Agency name" required>
                <Input
                  className={canEdit ? undefined : "text-cms-muted"}
                  disabled={saving}
                  onChange={(event) => edit({ name: event.target.value }, "name")}
                  readOnly={!canEdit}
                  required
                  trailing={lockIcon}
                  value={ready.draft.name}
                />
              </FormField>
              <FormField className={field} description={errors.replyTo ? undefined : "Invitations and notifications reply to this address."} error={errors.replyTo} label="Reply-to email">
                <Input
                  autoComplete="email"
                  className={canEdit ? undefined : "text-cms-muted"}
                  disabled={saving}
                  onChange={(event) => edit({ replyTo: event.target.value }, "replyTo")}
                  placeholder="team@studio.com"
                  readOnly={!canEdit}
                  trailing={lockIcon}
                  type="email"
                  value={ready.draft.replyTo}
                />
              </FormField>
            </div>
          </EditorSection>
          <EditorSection className={section} title="Team">
            <div className="flex flex-col gap-4">
              <FormField className={field} description={errors.teamDomains ? undefined : "Only addresses at these domains can join the team. Leave empty to allow any address."} descriptionBelow error={errors.teamDomains} label="Team email domains">
                <TagInput disabled={locked} onChange={(teamDomains) => edit({ teamDomains }, "teamDomains")} placeholder="Add a domain, like studio.com" value={ready.draft.teamDomains} />
              </FormField>
              <FormField className={field} description="Workspace admins at your clients can invite people from their own organisation. Off means only your team can invite." label="Clients can invite people">
                <Toggle checked={ready.draft.clientsCanInvite} disabled={locked} onChange={(clientsCanInvite) => edit({ clientsCanInvite })} />
              </FormField>
            </div>
          </EditorSection>
          <EditorSection className={section} title="Ownership">
            {ready.saved.owner ? (
              <div className="flex h-10 w-140 max-w-full items-center gap-3">
                <Avatar name={ready.saved.owner.name} size="sm" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-ui">
                  <span className="truncate font-medium text-cms-text">{ready.saved.owner.name}</span>
                  <span className="truncate text-cms-subtle">Owner · {ready.saved.owner.email}</span>
                </span>
                {isOwner ? <Button disabled={saving} onClick={() => transfer.show()}>Transfer ownership…</Button> : null}
              </div>
            ) : (
              <p className="m-0 text-ui text-cms-subtle">No one owns the agency yet.</p>
            )}
          </EditorSection>
        </form>
      )}

      {isOwner && ready?.saved.transferCandidates ? (
        <TransferOwnershipDialog
          agencyName={ready.saved.name}
          candidates={ready.saved.transferCandidates}
          key={`transfer-${transfer.key}`}
          onClose={transfer.hide}
          onFailure={(error, retry) => failed("Ownership couldn’t be transferred", error, retry, KEPT_COPY)}
          open={transfer.open}
          transfer={async (person) => {
            const saved = await agency.transferOwnership(person.id);
            settled("Ownership couldn’t be transferred");
            // Keep anything typed but not saved; only ownership changed.
            setState((current) => current.status === "ready" ? { ...current, saved: { ...current.saved, owner: saved.owner, transferCandidates: saved.transferCandidates } } : current);
            toast.push({ tone: "success", title: `${person.name} now owns ${saved.name}`, description: "You’re an admin now.", duration: 6000 });
          }}
        />
      ) : null}
      <ConfirmDialog
        cancelLabel="Keep editing"
        confirmLabel="Discard changes"
        description={discardCopy(changed)}
        onConfirm={() => {
          const proceed = leaving;
          setLeaving(undefined);
          // The changes are gone, so a failed save of them no longer matters.
          settled("Settings couldn’t be saved");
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

type TransferOwnershipDialogProps = {
  agencyName: string;
  candidates: PersonSummary[];
  onClose: () => void;
  onFailure: (error: unknown, retry: () => void) => void;
  open: boolean;
  transfer: (person: PersonSummary) => Promise<void>;
};

/** The owner hands the agency to an admin. Only the new owner can hand it back, so Transfer is the danger button. */
function TransferOwnershipDialog({ agencyName, candidates, onClose, onFailure, open, transfer }: TransferOwnershipDialogProps) {
  const formId = useId();
  const [personId, setPersonId] = useState(candidates[0]?.id ?? "");
  const person = candidates.find(({ id }) => id === personId);
  const form = useDialogForm({
    fields: [] as const,
    submit: () => person ? transfer(person) : Promise.resolve(),
    onDone: () => onClose(),
    onFailure
  });
  const footer = <DialogFooter busy={form.busy} busyLabel="Transferring…" canSubmit={Boolean(person)} formId={formId} onCancel={onClose} submitLabel="Transfer ownership" submitVariant="danger" />;

  return (
    <Modal bodyClassName="p-4" className="w-110" footer={footer} onClose={onClose} open={open} title="Transfer ownership">
      <DialogForm busy={form.busy} busyLabel="Transferring ownership…" formId={formId} onSubmit={(event) => { event.preventDefault(); void form.run(); }}>
        <p className="m-0 text-ui text-cms-muted">Choose an admin to own {agencyName}. Only the owner can transfer ownership again. You stay on the team as an admin.</p>
        <FormField className="mb-0" description={candidates.length ? "Only admins can become the owner." : "Make someone an admin on the Team tab first. Only admins can become the owner."} descriptionBelow label="New owner">
          <Select
            size="sm"
            disabled={form.busy || !candidates.length}
            onValueChange={setPersonId}
            options={candidates.map(({ id, name }) => ({ value: id, label: name }))}
            value={personId}
          />
        </FormField>
      </DialogForm>
    </Modal>
  );
}
