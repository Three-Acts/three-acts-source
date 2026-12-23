import { useId, useState, type FormEvent } from "react";
import { Avatar, Checkbox, FormField, Input, Modal, Select } from "../atoms";
import { DialogFooter, DialogForm } from "./dialog-form";
import { useDialogForm } from "./use-dialog-form";
import { plural } from "../../lib/plural";
import { teamRoleCopy } from "./team-text";
import type { PickableWorkspace } from "./workspace-picker";
import { WorkspacePicker } from "./workspace-picker";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type InviteTeammateDialogProps = {
  agencyName: string;
  invite: (input: { email: string; role: "admin" | "editor"; workspaceKeys: string[] }) => Promise<void>;
  onClose: () => void;
  /** A failure that isn't about one field: a toast, with Try again when it can help. */
  onFailure: (email: string, error: unknown, retry: () => void) => void;
  open: boolean;
  workspaces: PickableWorkspace[];
};

/** Invite someone to the agency team. Editors get the workspaces they'll open; admins open everything, so the field goes. */
export function InviteTeammateDialog({ agencyName, invite, onClose, onFailure, open, workspaces }: InviteTeammateDialogProps) {
  const formId = useId();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "editor">("editor");
  const [workspaceKeys, setWorkspaceKeys] = useState<string[]>([]);
  const form = useDialogForm({
    fields: ["email", "workspaceKeys"] as const,
    submit: () => invite({ email: email.trim(), role, workspaceKeys: role === "editor" ? workspaceKeys : [] }),
    onDone: () => onClose(),
    onFailure: (error, retry) => onFailure(email.trim(), error, retry),
    fieldMessage: (refusal) => refusal.code === "already_on_team" ? `${email.trim()} is already on the team.` : refusal.message
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!EMAIL.test(email.trim())) return form.setErrors({ email: "Enter a full email address, like name@studio.com." });
    void form.run();
  }

  return (
    <Modal
      bodyClassName="p-4"
      className="w-110"
      footer={<DialogFooter busy={form.busy} busyLabel="Sending…" canSubmit={Boolean(email.trim())} formId={formId} onCancel={onClose} submitLabel="Send invitation" />}
      onClose={onClose}
      open={open}
      title={`Invite to ${agencyName}`}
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
            placeholder="name@studio.com"
            required
            type="email"
            value={email}
          />
        </FormField>
        <FormField className="mb-0" description={teamRoleCopy[role].invite} descriptionBelow label="Role">
          <Select
            size="sm"
            disabled={form.busy}
            onValueChange={(next) => setRole(next === "admin" ? "admin" : "editor")}
            options={[{ value: "editor", label: "Editor" }, { value: "admin", label: "Admin" }]}
            value={role}
          />
        </FormField>
        {role === "editor" ? (
          <FormField className="mb-0" description={form.errors.workspaceKeys ? undefined : "Add more later from the Team tab."} descriptionBelow error={form.errors.workspaceKeys} label="Workspaces">
            <WorkspacePicker
              disabled={form.busy}
              onChange={(keys) => {
                setWorkspaceKeys(keys);
                form.setErrors({});
              }}
              value={workspaceKeys}
              workspaces={workspaces}
            />
          </FormField>
        ) : null}
      </DialogForm>
    </Modal>
  );
}

export type AccessWorkspace = PickableWorkspace & { logoUrl?: string; siteCount: number };

type WorkspaceAccessDialogProps = {
  /** The editor whose access this is. */
  name: string;
  current: string[];
  onClose: () => void;
  onFailure: (error: unknown, retry: () => void) => void;
  open: boolean;
  save: (keys: string[]) => Promise<void>;
  workspaces: AccessWorkspace[];
};

/** Which client workspaces an editor on the team can open. Admins open every workspace, so they never get this. */
export function WorkspaceAccessDialog({ current, name, onClose, onFailure, open, save, workspaces }: WorkspaceAccessDialogProps) {
  const formId = useId();
  const [chosen, setChosen] = useState(() => new Set(current));
  const form = useDialogForm({
    fields: [] as const,
    submit: () => save(workspaces.filter(({ key }) => chosen.has(key)).map(({ key }) => key)),
    onDone: () => onClose(),
    onFailure
  });
  const changed = chosen.size !== current.length || current.some((key) => !chosen.has(key));
  const ticked = workspaces.filter(({ key }) => chosen.has(key)).length;

  return (
    <Modal
      bodyClassName="p-4"
      className="w-110"
      footer={<DialogFooter busy={form.busy} busyLabel="Saving…" canSubmit={changed} formId={formId} onCancel={onClose} submitLabel="Save access" />}
      onClose={onClose}
      open={open}
      title="Workspace access"
    >
      <DialogForm busy={form.busy} busyLabel="Saving access…" formId={formId} onSubmit={(event) => { event.preventDefault(); void form.run(); }}>
        <p className="m-0 text-ui text-cms-muted" id={`${formId}-description`}>{name} can open the workspaces ticked here. Admins open every workspace.</p>
        <fieldset aria-describedby={`${formId}-description`} className="m-0 min-w-0 border-0 p-0" disabled={form.busy}>
          <legend className="sr-only">Workspaces {name} can open</legend>
          <ul className="m-0 list-none overflow-hidden rounded-[6px] border border-cms-line-strong p-0">
            {workspaces.map((workspace) => (
              <li className="border-b border-cms-line last:border-b-0" key={workspace.key}>
                <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 transition-colors hover:bg-cms-raised">
                  <Checkbox
                    checked={chosen.has(workspace.key)}
                    onChange={(checked) => setChosen((previous) => {
                      const next = new Set(previous);
                      if (checked) next.add(workspace.key);
                      else next.delete(workspace.key);
                      return next;
                    })}
                  />
                  <Avatar className="size-6" name={workspace.name} shape="workspace" src={workspace.logoUrl} />
                  <span className="min-w-0 flex-1 truncate text-ui font-medium text-cms-text">{workspace.name}</span>
                  <span className="shrink-0 text-ui text-cms-subtle">{plural(workspace.siteCount, "site", "sites")}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
        <p aria-live="polite" className="m-0 text-ui text-cms-subtle">{ticked} of {plural(workspaces.length, "workspace", "workspaces")}</p>
      </DialogForm>
    </Modal>
  );
}
