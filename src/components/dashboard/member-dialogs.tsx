import { useId, useState, type FormEvent } from "react";
import { PencilLineIcon, UserCircleIcon } from "@phosphor-icons/react";
import type { WorkspaceRole } from "@three-acts/authoring/agency";
import type { EditorAccess, WorkspaceInvitation } from "../../cms/agency-client";
import { EditorAccessPicker, type AccessOptions } from "./editor-access";
import { FormField, Input, Modal, Select } from "../atoms";
import { DialogFooter, DialogForm } from "./dialog-form";
import { useDialogForm } from "./use-dialog-form";
import { workspaceRoleCopy } from "./member-text";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const roleOptions = (["editor", "admin"] as const).map((value) => ({
  value,
  label: workspaceRoleCopy[value].label,
  description: workspaceRoleCopy[value].option,
  icon: value === "admin" ? <UserCircleIcon aria-hidden="true" size={13} /> : <PencilLineIcon aria-hidden="true" size={13} />
}));

type InviteMemberDialogProps = {
  workspaceName: string;
  accessOptions?: AccessOptions;
  invite: (input: WorkspaceInvitation) => Promise<void>;
  onClose: () => void;
  /** A failure that isn't about one field: a toast, with Try again when it can help. */
  onFailure: (email: string, error: unknown, retry: () => void) => void;
  open: boolean;
};

/** Invite someone to a client workspace as an editor or an admin. */
export function InviteMemberDialog({ accessOptions, invite, onClose, onFailure, open, workspaceName }: InviteMemberDialogProps) {
  const formId = useId();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<WorkspaceRole>("editor");
  const [access, setAccess] = useState<EditorAccess | null>({ projects: [], sites: [] });
  const restricted = role === "editor" && accessOptions ? access : null;
  const needsSelection = restricted && !restricted.sites.length && !restricted.projects.length;
  const entered = email.trim();
  const form = useDialogForm({
    fields: ["email", "access"] as const,
    submit: () => invite({ email: entered, role, ...(restricted && { access: restricted }) }),
    onDone: () => onClose(),
    onFailure: (error, retry) => onFailure(entered, error, retry),
    fieldMessage: (refusal) => refusal.code === "already_member" ? `${entered} is already a member of ${workspaceName}.`
      : refusal.code === "already_invited" ? `${entered} already has an invitation. Resend it from the table.`
      : refusal.message
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!EMAIL.test(entered)) return form.setErrors({ email: "Enter a full email address, like name@example.com." });
    if (needsSelection) return;
    void form.run();
  }

  return (
    <Modal
      bodyClassName="p-0"
      className="w-110"
      footer={<DialogFooter busy={form.busy} busyLabel="Sending…" canSubmit={EMAIL.test(entered) && !needsSelection} formId={formId} onCancel={onClose} submitLabel="Send invitation" />}
      onClose={onClose}
      open={open}
      title={`Invite to ${workspaceName}`}
    >
      <DialogForm busy={form.busy} busyLabel="Sending invitation…" className="flex flex-col" formId={formId} onSubmit={submit}>
        <div className="flex flex-col gap-4 p-4">
          <FormField className="mb-0" error={form.errors.email} label="Email address" required>
            <Input
              autoComplete="off"
              autoFocus
              disabled={form.busy}
              onChange={(event) => {
                setEmail(event.target.value);
                form.setErrors({});
              }}
              placeholder="name@example.com"
              required
              type="email"
              value={email}
            />
          </FormField>
          <FormField className="mb-0" description={accessOptions && role === "editor" ? "Editors can edit and publish the sites you grant." : workspaceRoleCopy[role].field(workspaceName)} descriptionBelow label="Role">
            <Select
              size="sm"
              disabled={form.busy}
              onValueChange={(next) => setRole(next === "admin" ? "admin" : "editor")}
              options={accessOptions ? [{ ...roleOptions[0], description: "Edit and publish selected sites." }, roleOptions[1]] : roleOptions}
              renderValue={(option) => option.label}
              value={role}
            />
          </FormField>
        </div>
        {role === "editor" && accessOptions ? (
          <div className="border-t border-cms-line">
            <EditorAccessPicker options={accessOptions} value={access} disabled={form.busy} error={form.errors.access}
              onChange={next => { setAccess(next); form.setErrors({}); }} />
          </div>
        ) : null}
      </DialogForm>
    </Modal>
  );
}

export function EditorAccessDialog({ current, name, options, save, open, onClose, onFailure }: {
  current: EditorAccess | null;
  name: string;
  options: AccessOptions;
  save: (access: EditorAccess | null) => Promise<void>;
  open: boolean;
  onClose: () => void;
  onFailure: (error: unknown, retry: () => void) => void;
}) {
  const formId = useId();
  const [access, setAccess] = useState(current);
  const form = useDialogForm({
    fields: ["access"] as const,
    submit: () => save(access),
    onDone: onClose,
    onFailure
  });
  const changed = JSON.stringify(current) !== JSON.stringify(access);
  const canSave = changed && (!access || Boolean(access.projects.length || access.sites.length));
  return (
    <Modal
      bodyClassName="p-0"
      className="w-110"
      footer={<DialogFooter busy={form.busy} busyLabel="Saving…" canSubmit={canSave} formId={formId} onCancel={onClose} submitLabel="Save access" />}
      onClose={onClose}
      open={open}
      title={`Site access for ${name}`}
    >
      <DialogForm busy={form.busy} busyLabel="Saving access…" formId={formId}
        onSubmit={event => { event.preventDefault(); if (canSave) void form.run(); }}>
        <EditorAccessPicker held={current} options={options} value={access} disabled={form.busy} error={form.errors.access}
          onChange={next => { setAccess(next); form.setErrors({}); }} />
      </DialogForm>
    </Modal>
  );
}
