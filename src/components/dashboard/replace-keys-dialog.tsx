import { useId, useState } from "react";
import type { AffectedPayments } from "../../cms/site-config";
import { copyText } from "../../lib/copy-text";
import { formatDateTime } from "../../lib/format";
import { Button, Checkbox, Modal } from "../atoms";
import { KeyField } from "./config-section";
import type { SaveConfig } from "./use-config-save";
import { DialogFooter, DialogForm } from "./dialog-form";
import { affectedPaymentsText, configFailure, enteredKeys, missingKeys, replacedTogether, type ConfigErrors, type KeyRow } from "./site-config-text";

/** Replaces leaked keys at once, then lists the payments someone must check with the provider. */
export function ReplaceKeysDialog({ onClose, onReplaced, open, rows, save }: {
  onClose: () => void;
  onReplaced: () => void;
  open: boolean;
  rows: KeyRow[];
  save: SaveConfig;
}) {
  const formId = useId();
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<ConfigErrors>({});
  const [message, setMessage] = useState<string>();
  const [affected, setAffected] = useState<AffectedPayments>();
  const [copied, setCopied] = useState("");
  const together = replacedTogether(rows, false);
  const secrets = enteredKeys(keys);

  async function submit() {
    if (!secrets || !understood || busy) return;
    const missing = missingKeys(rows, keys, together);
    setErrors(missing);
    setMessage(undefined);
    if (Object.keys(missing).length) return;
    setBusy(true);
    try {
      const saved = await save({ secrets, confirmCompromised: true });
      setKeys({});
      setAffected(saved.affectedPayments ?? { total: 0, attempts: [] });
      onReplaced();
    } catch (error) {
      const found = configFailure(error, rows.map(({ name }) => `secrets.${name}`));
      setErrors(found.fields);
      setMessage(found.changed ? "These settings changed since you opened them. Close this, reload the page and try again." : found.message);
    } finally {
      setBusy(false);
    }
  }

  if (affected) {
    return (
      <Modal
        bodyClassName="p-4"
        className="w-110"
        footer={(
          <>
            {affected.total ? <Button onClick={() => void copyText(affectedPaymentsText(affected)).then((done) => setCopied(done ? "List copied." : "Couldn’t copy. Select the list to copy it."))}>Copy list</Button> : null}
            <Button onClick={onClose} variant="primary">Done</Button>
          </>
        )}
        onClose={onClose}
        open={open}
        title="Keys replaced"
      >
        <div className="flex flex-col gap-3 text-ui">
          <p className="m-0" role="status">
            {affected.total
              ? `${affected.total} ${affected.total === 1 ? "payment was" : "payments were"} in progress. Check each one with the provider, because it may not finish by itself. This list isn’t shown again.`
              : "No payments were in progress, so there’s nothing to check."}
          </p>
          {affected.attempts.length ? (
            <ul aria-label="Payments to check" className="m-0 max-h-60 list-none divide-y divide-cms-line overflow-auto rounded-cms border border-cms-line-strong p-0" tabIndex={0}>
              {affected.attempts.map(({ attemptId, createdAt, reference }) => (
                <li className="flex flex-col gap-0.5 px-3 py-2" key={attemptId}>
                  <span className="wrap-anywhere font-medium text-cms-text">{reference ?? "Not sent to the provider yet"}</span>
                  <span className="wrap-anywhere text-cms-subtle">{formatDateTime(createdAt)} · {attemptId}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {affected.total > affected.attempts.length ? <p className="m-0 text-cms-muted">Showing the first {affected.attempts.length}. Find the rest with the provider.</p> : null}
          <p className="m-0 text-cms-muted empty:hidden" role="status">{copied}</p>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      bodyClassName="p-4"
      className="w-110"
      footer={<DialogFooter busy={busy} busyLabel="Replacing…" canSubmit={Boolean(secrets) && understood} formId={formId} onCancel={onClose} submitLabel="Replace keys now" submitVariant="danger" />}
      onClose={() => !busy && onClose()}
      open={open}
      title="Replace leaked keys"
    >
      <DialogForm busy={busy} busyLabel="Replacing keys…" className="flex flex-col gap-4 text-ui" formId={formId} onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <p className="m-0 text-cms-muted">
          Create new keys with the provider first and cancel the old ones there. {together ? "Enter every key: they’re saved together." : "Fill in each key that leaked. Leave the others empty to keep them."}
        </p>
        {rows.map((row) => (
          <KeyField
            disabled={busy}
            editing
            error={errors[`secrets.${row.name}`]}
            key={row.name}
            onChange={(value) => { setKeys((current) => ({ ...current, [row.name]: value })); setErrors({}); }}
            required={together}
            row={{ ...row, label: `New ${row.label.toLowerCase()}` }}
            value={keys[row.name] ?? ""}
          />
        ))}
        <label className="flex items-start gap-2">
          <Checkbox ariaLabel="I’ll check the payments in progress with the provider" checked={understood} className="mt-0.5 shrink-0" disabled={busy} onChange={setUnderstood} />
          <span>Payments in progress may not finish by themselves. I’ll check them with the provider.</span>
        </label>
        {message ? <p className="m-0 text-cms-danger" role="alert">{message}</p> : null}
      </DialogForm>
    </Modal>
  );
}
