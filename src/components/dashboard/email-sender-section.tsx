import { useState } from "react";
import { Button, ConfirmDialog, FormField, Input } from "../atoms";
import { CancelChanges, ConfigForm, ConfigNote, SaveFailure } from "./config-section";
import { configField, useConfigSave, type ConfigSectionProps } from "./use-config-save";
import { emailDraft, emailFromDraft, validateEmail, type EmailDraft } from "./site-config-text";

const FIELDS = ["email.from", "email.replyTo"];

/** Who emails from this site come from. They always go out through the agency's email account. */
export function EmailSenderSection({ config, onSaved, ...props }: ConfigSectionProps) {
  const stored = config.source.email === "stored";
  const saved = emailDraft(stored ? config.email : null);
  const [edited, setEdited] = useState<EmailDraft>();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const draft = edited ?? saved;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const form = useConfigSave(props, dirty, FIELDS);

  function edit(patch: Partial<EmailDraft>, field: string) {
    setEdited({ ...draft, ...patch });
    form.clear(field);
  }

  const reset = () => setEdited(undefined);

  async function submit() {
    if (!dirty) return;
    const found = validateEmail(draft);
    form.setErrors(found);
    if (Object.keys(found).length) return;
    if (!await form.run({ email: emailFromDraft(draft) })) return;
    reset();
    onSaved("Email sender saved");
  }

  async function remove() {
    if (!await form.run({ email: null })) return;
    reset();
    onSaved("Email sender removed", "Emails from this site use the agency’s sender again.");
  }

  return (
    <>
      <ConfigForm label="Email sender" onSubmit={() => void submit()} title="Email sender">
        <ConfigNote>
          {stored ? "Used for form replies and shopper account emails. Invitations always come from the agency."
            : config.email ? `Emails from this site come from the agency’s sender, ${config.email.from}. It was set up by your developer. Add a sender to use the site’s own.`
            : "No sender is set up, so this site can’t send emails yet."}
        </ConfigNote>
        <FormField className={configField} description="What people see in their inbox." error={form.errors.name} label="Sender name">
          <Input autoComplete="off" disabled={form.busy} onChange={(event) => edit({ name: event.target.value }, "name")} value={draft.name} />
        </FormField>
        <FormField className={configField} description="Emails go out through the agency’s email account. This address’s domain must be verified there, or emails won’t arrive." error={form.errors["email.from"]} label="Sender email address" required>
          <Input autoComplete="off" disabled={form.busy} onChange={(event) => edit({ address: event.target.value }, "email.from")} required type="email" value={draft.address} />
        </FormField>
        <FormField className={configField} description="Where replies go. Leave empty to use the sender address." error={form.errors["email.replyTo"]} label="Reply-to email address">
          <Input autoComplete="off" disabled={form.busy} onChange={(event) => edit({ replyTo: event.target.value }, "email.replyTo")} type="email" value={draft.replyTo} />
        </FormField>
        <SaveFailure busy={form.busy} failure={form.failure} onReload={() => void form.reload(reset)} />
        <div className="flex flex-wrap gap-2">
          <Button disabled={!dirty || form.busy} type="submit" variant="primary">{form.busy ? "Saving…" : "Save email sender"}</Button>
          {dirty ? <CancelChanges disabled={form.busy} onCancel={() => { reset(); form.clear(...Object.keys(form.errors)); }} />
            : stored ? <Button disabled={form.busy} onClick={() => setConfirmRemove(true)} variant="ghost">Use the agency’s sender…</Button> : null}
        </div>
      </ConfigForm>
      <ConfirmDialog
        confirmLabel="Use the agency’s sender"
        confirmVariant="primary"
        description="This removes the site’s sender. Emails from this site then come from the agency."
        onConfirm={() => void remove()}
        onOpenChange={(open) => !open && setConfirmRemove(false)}
        open={confirmRemove}
        title="Use the agency’s sender?"
      />
    </>
  );
}
