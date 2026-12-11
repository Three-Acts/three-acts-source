import { useId, useState, type FormEvent } from "react";
import { PencilLine, UserCircle } from "lucide-react";
import type { WorkspaceRole } from "@three-acts/authoring/agency";
import { FormField, Input, Modal, Select } from "../atoms";
import { DialogFooter, DialogForm } from "./dialog-form";
import { useDialogForm } from "./use-dialog-form";
import { workspaceRoleCopy } from "./member-text";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const roleOptions = (["editor", "admin"] as const).map((value) => ({
  value,
  label: workspaceRoleCopy[value].label,
  description: workspaceRoleCopy[value].option,
  icon: value === "admin" ? <UserCircle aria-hidden="true" size={13} /> : <PencilLine aria-hidden="true" size={13} />
}));

type InviteMemberDialogProps = {
  workspaceName: string;
  invite: (input: { email: string; role: WorkspaceRole }) => Promise<void>;
  onClose: () => void;
  /** A failure that isn't about one field: a toast, with Try again when it can help. */
  onFailure: (email: string, error: unknown, retry: () => void) => void;
  open: boolean;
};

/** Invite someone to a client workspace as an editor or an admin. */
export function InviteMemberDialog({ invite, onClose, onFailure, open, workspaceName }: InviteMemberDialogProps) {
  const formId = useId();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<WorkspaceRole>("editor");
  const entered = email.trim();
  const form = useDialogForm({
    fields: ["email"] as const,
    submit: () => invite({ email: entered, role }),
    onDone: () => onClose(),
    onFailure: (error, retry) => onFailure(entered, error, retry),
    fieldMessage: (refusal) => refusal.code === "already_member" ? `${entered} is already a member of ${workspaceName}.`
      : refusal.code === "already_invited" ? `${entered} already has an invitation. Resend it from the table.`
      : refusal.message
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!EMAIL.test(entered)) return form.setErrors({ email: "Enter a full email address, like name@example.com." });
    void form.run();
  }

  return (
    <Modal
      bodyClassName="p-4"
      className="w-110"
      footer={<DialogFooter busy={form.busy} busyLabel="Sending…" canSubmit={EMAIL.test(entered)} formId={formId} onCancel={onClose} submitLabel="Send invitation" />}
      onClose={onClose}
      open={open}
      title={`Invite to ${workspaceName}`}
    >
      <DialogForm busy={form.busy} busyLabel="Sending invitation…" className="flex flex-col gap-4" formId={formId} onSubmit={submit}>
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
        <FormField className="mb-0" description={workspaceRoleCopy[role].field(workspaceName)} descriptionBelow label="Role">
          <Select
            size="sm"
            disabled={form.busy}
            onValueChange={(next) => setRole(next === "admin" ? "admin" : "editor")}
            options={roleOptions}
            renderValue={(option) => option.label}
            value={role}
          />
        </FormField>
      </DialogForm>
    </Modal>
  );
}
