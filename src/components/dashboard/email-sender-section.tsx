import { useState } from "react";
import { EMAIL_KEY } from "../../cms/site-config";
import { Button, ConfirmDialog, FormField, Input } from "../atoms";
import { CancelChanges, ConfigForm, ConfigNote, KeyField, SaveFailure } from "./config-section";
import { configField, useConfigSave, type ConfigSectionProps } from "./use-config-save";
import { emailDraft, emailFromDraft, validateEmail, type EmailDraft, type KeyRow } from "./site-config-text";

const FIELDS = ["email.from", "email.replyTo", `secrets.${EMAIL_KEY}`];

/** Who emails from this site come from, and optionally the site's own Resend account. */
export function EmailSenderSection({ config, onSaved, ...props }: ConfigSectionProps) {
  const stored = config.source.email === "stored";
  const saved = emailDraft(stored ? config.email : null);
  const [edited, setEdited] = useState<EmailDraft>();
  const [key, setKey] = useState("");
  const [enteringKey, setEnteringKey] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const draft = edited ?? saved;
  const source = config.source.credentials?.[EMAIL_KEY] ?? "none";
  const row: KeyRow = { name: EMAIL_KEY, label: "Resend API key", source, savedAt: config.secrets?.[EMAIL_KEY]?.updatedAt };
  const newKey = enteringKey ? key.trim() : "";
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved) || Boolean(newKey);
  const form = useConfigSave(props, dirty, FIELDS);
  const cannotSaveKeys = config.encryption !== true;

  function edit(patch: Partial<EmailDraft>, field: string) {
    setEdited({ ...draft, ...patch });
    form.clear(field);
  }

  function reset() {
    setEdited(undefined);
    setKey("");
    setEnteringKey(false);
  }

  async function submit() {
    if (!dirty) return;
    // A key without a sender would send the agency's address through the site's account.
    const found = validateEmail(draft);
    form.setErrors(found);
    if (Object.keys(found).length) return;
    if (!await form.run({ email: emailFromDraft(draft), ...(newKey ? { secrets: { [EMAIL_KEY]: newKey } } : {}) })) return;
    reset();
    onSaved("Email sender saved");
  }

  async function remove() {
    if (!await form.run({ email: null, ...(source === "stored" ? { secrets: { [EMAIL_KEY]: null } } : {}) })) return;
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
        <FormField className={configField} error={form.errors["email.from"]} label="Sender email address" required>
          <Input autoComplete="off" disabled={form.busy} onChange={(event) => edit({ address: event.target.value }, "email.from")} required type="email" value={draft.address} />
        </FormField>
        <FormField className={configField} description="Where replies go. Leave empty to use the sender address." error={form.errors["email.replyTo"]} label="Reply-to email address">
          <Input autoComplete="off" disabled={form.busy} onChange={(event) => edit({ replyTo: event.target.value }, "email.replyTo")} type="email" value={draft.replyTo} />
        </FormField>
        {enteringKey ? (
          <KeyField
            autoFocus
            description="From the site’s own Resend account. It’s never shown again."
            disabled={form.busy}
            editing
            error={form.errors[`secrets.${EMAIL_KEY}`]}
            onChange={(value) => { setKey(value); form.clear(`secrets.${EMAIL_KEY}`); }}
            row={row}
            value={key}
          />
        ) : (
          <div className="flex w-140 max-w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 text-ui">
            <span className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
              <span className="font-medium text-cms-muted">Email account</span>
              <span className="text-cms-text">
                {source === "stored" ? `The site’s own Resend account. Key saved${row.savedAt ? ` ${new Date(row.savedAt).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" })}` : ""}`
                  : source === "environment" ? "The agency’s account. The sender’s domain must be verified there."
                  : "No account yet. Add a Resend key so this site can send emails."}
              </span>
              {cannotSaveKeys ? <span className="text-cms-subtle">Keys can’t be saved here yet. Your developer needs to set SOURCE_SECRETS_KEY first.</span> : null}
            </span>
            {cannotSaveKeys ? null : <Button disabled={form.busy} onClick={() => setEnteringKey(true)}>{source === "stored" ? "Replace key" : "Use the site’s own account"}</Button>}
          </div>
        )}
        <SaveFailure busy={form.busy} failure={form.failure} onReload={() => void form.reload(reset)} />
        <div className="flex flex-wrap gap-2">
          <Button disabled={!dirty || form.busy} type="submit" variant="primary">{form.busy ? "Saving…" : "Save email sender"}</Button>
          {dirty || enteringKey ? <CancelChanges disabled={form.busy} onCancel={() => { reset(); form.clear(...Object.keys(form.errors)); }} />
            : stored || source === "stored" ? <Button disabled={form.busy} onClick={() => setConfirmRemove(true)} variant="ghost">Use the agency’s sender…</Button> : null}
        </div>
      </ConfigForm>
      <ConfirmDialog
        confirmLabel="Use the agency’s sender"
        confirmVariant="primary"
        description={source === "stored" ? "This removes the site’s sender and its saved Resend key. You’d need to enter the key again to go back." : "This removes the site’s sender. Emails from this site then come from the agency."}
        onConfirm={() => void remove()}
        onOpenChange={(open) => !open && setConfirmRemove(false)}
        open={confirmRemove}
        title="Use the agency’s sender?"
      />
    </>
  );
}
