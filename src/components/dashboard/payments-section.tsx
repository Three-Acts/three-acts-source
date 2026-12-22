import { useEffect, useState } from "react";
import type { PaymentMode } from "../../cms/site-config";
import { Button, Checkbox, ConfirmDialog, FormField, Select, StatusBadge } from "../atoms";
import { CancelChanges, ConfigForm, ConfigNote, KeyField, SaveFailure } from "./config-section";
import { configField, useConfigSave, type ConfigSectionProps } from "./use-config-save";
import { ReplaceKeysDialog } from "./replace-keys-dialog";
import { editableFrom, enteredKeys, keyErrors, keyRows, paymentsDraft, paymentsStatus, replacedTogether, type PaymentsDraft } from "./site-config-text";
import { useDialog } from "./use-dialog";

const FIELDS = ["payments.provider", "payments.mode", "payments.methods"];

/** True once `time` has passed. Rerenders at that moment. */
function usePassed(time: number | undefined): boolean {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (time === undefined) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, time - Date.now()) + 50);
    return () => clearTimeout(timer);
  }, [time]);
  return time !== undefined && now >= time;
}

/** Provider, test or live, methods and keys. What could strand a payment in progress is locked until payments are paused. */
export function PaymentsSection({ config, onSaved, ...props }: ConfigSectionProps) {
  const providers = config.providers ?? [];
  const payments = config.payments ?? undefined;
  const saved = paymentsDraft(payments, providers);
  const [edited, setEdited] = useState<PaymentsDraft>();
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [replacing, setReplacing] = useState<string[]>([]);
  const [asked, setAsked] = useState<string>();
  const draft = edited ?? saved;
  const provider = providers.find(({ id }) => id === draft.provider);
  const rows = keyRows(config, provider);
  const inUse = Boolean(payments) && keyRows(config, providers.find(({ id }) => id === payments?.provider)).some(({ source }) => source !== "none");
  const from = editableFrom(payments);
  const passed = usePassed(from);
  const unlocked = !payments || passed;
  const accountChanges = Boolean(payments) && (draft.provider !== payments?.provider || draft.mode !== payments?.mode);
  const together = replacedTogether(rows, accountChanges);
  const cannotSaveKeys = config.encryption !== true;
  const noKeys = rows.every(({ source }) => source === "none");
  const editing = (name: string) => noKeys || accountChanges || replacing.includes(name);
  const secrets = enteredKeys(Object.fromEntries(rows.filter(({ name }) => editing(name)).map(({ name }) => [name, keys[name] ?? ""])));
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  const dirty = changed || Boolean(secrets);
  const form = useConfigSave(props, dirty, [...FIELDS, ...rows.map(({ name }) => `secrets.${name}`)]);
  const [confirmPause, setConfirmPause] = useState(false);
  const emergency = useDialog(inUse && config.encryption === true);
  const status = paymentsStatus(payments);

  function edit(patch: Partial<PaymentsDraft>, field: string) {
    setEdited({ ...draft, ...patch });
    form.clear(field, "secrets");
  }

  function reset() {
    setEdited(undefined);
    setKeys({});
    setReplacing([]);
    setAsked(undefined);
  }

  async function submit() {
    if (!dirty && payments) return;
    const errors = keyErrors(rows, keys, { canSave: !cannotSaveKeys, needed: noKeys || accountChanges, together });
    if (!draft.provider) errors["payments.provider"] = "Choose a payment provider.";
    else if (!draft.methods.length) errors["payments.methods"] = "Choose at least one way to pay.";
    form.setErrors(errors);
    if (Object.keys(errors).length || !draft.mode) return;
    const next = {
      provider: draft.provider, mode: draft.mode, methods: draft.methods,
      ...(payments?.refunds !== undefined ? { refunds: payments.refunds } : {})
    };
    if (!await form.run({ ...(changed || !payments ? { payments: next } : {}), ...(secrets ? { secrets } : {}) })) return;
    reset();
    onSaved("Payments saved", payments?.paused ? "Payments are still paused. Resume them when you’re ready." : undefined);
  }

  /** Sends what's saved, never the unsaved edits beside it. */
  async function setPaused(paused: boolean) {
    if (!payments) return;
    const { provider: id, mode, methods, refunds } = payments;
    if (!await form.run({ payments: { provider: id, mode, methods, ...(refunds !== undefined ? { refunds } : {}), paused } })) return;
    onSaved(paused ? "Payments paused" : "Payments resumed", paused ? "Shoppers can’t start a new payment. Payments already started carry on." : "Shoppers can pay again.");
  }

  const locked = form.busy || !unlocked;

  return (
    <>
      <ConfigForm label="Payments" onSubmit={() => void submit()} title="Payments">
        <div className="flex w-140 max-w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-cms-lg border border-cms-line-strong bg-cms-surface px-4 py-3">
          <span className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5 text-ui">
            <StatusBadge label={status.label} tone={status.tone} />
            <span className="text-cms-muted">
              {!payments ? "Shoppers can’t pay on this site yet."
                : payments.paused ? "Shoppers can’t start a new payment."
                : payments.mode === "live" ? "Shoppers pay with real money."
                : "No real money is taken. Orders are marked Test and left out of totals."}
            </span>
          </span>
          {payments ? payments.paused
            ? <Button disabled={form.busy} onClick={() => void setPaused(false)}>Resume payments</Button>
            : <Button disabled={form.busy} onClick={() => setConfirmPause(true)}>Pause payments</Button> : null}
        </div>
        {config.source.payments === "environment" ? (
          <ConfigNote>These settings come from the API’s environment. Pausing or saving here replaces them for this site.</ConfigNote>
        ) : null}
        {payments && !unlocked ? (
          <ConfigNote>
            {from === undefined
              ? "To change the provider, mode or keys, pause payments first. Open payments must finish before a change can be saved."
              : "Paused. Checkouts already started get a minute to finish, then you can change the provider, mode and keys."}
          </ConfigNote>
        ) : null}
        <FormField className={configField} error={form.errors["payments.provider"]} label="Payment provider" required>
          <Select
            disabled={locked || (!providers.length)}
            onValueChange={(id) => edit({ provider: id, methods: providers.find((item) => item.id === id)?.methods.map((method) => method.id) ?? [] }, "payments.provider")}
            options={[...(draft.provider ? [] : [{ value: "", label: "Choose a provider", placeholder: true }]), ...providers.map(({ id, label }) => ({ value: id, label }))]}
            value={draft.provider}
          />
        </FormField>
        <FormField className={configField} description={draft.mode === "live" ? "Shoppers pay with real money." : "Try the checkout with the provider’s test cards. No real money is taken."} descriptionBelow error={form.errors["payments.mode"]} label="Mode" required>
          <Select
            disabled={locked}
            onValueChange={(mode) => edit({ mode: mode as PaymentMode }, "payments.mode")}
            options={[{ value: "test", label: "Test" }, ...(provider?.status === "sandbox-only" ? [] : [{ value: "live", label: "Live" }])]}
            value={draft.mode}
          />
        </FormField>
        {provider ? (
          <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0 text-ui">
            <legend className="mb-1.5 p-0 font-medium text-cms-muted">Ways to pay</legend>
            {provider.methods.map(({ id, label }) => (
              <label className="flex w-fit items-center gap-2" key={id}>
                <Checkbox
                  ariaLabel={label}
                  checked={draft.methods.includes(id)}
                  disabled={form.busy}
                  onChange={(checked) => edit({ methods: checked ? [...draft.methods, id] : draft.methods.filter((method) => method !== id) }, "payments.methods")}
                />
                {label}
              </label>
            ))}
            {form.errors["payments.methods"] ? <p className="m-0 text-cms-danger" role="alert">{form.errors["payments.methods"]}</p> : null}
          </fieldset>
        ) : null}
        {rows.length ? (
          <div className="flex flex-col gap-3">
            {cannotSaveKeys ? <ConfigNote>Keys can’t be saved here yet. Whoever runs the API needs to set SOURCE_SECRETS_KEY first.</ConfigNote>
              : noKeys || accountChanges || (together && replacing.length > 0) ? <ConfigNote>{accountChanges ? `${draft.mode === "live" ? "Live" : "Test"} mode needs its own keys. ` : ""}Enter both keys from the same {provider?.label} account. They’re saved together and never shown again.</ConfigNote>
              : null}
            {rows.map((row) => (
              <KeyField
                  autoFocus={asked === row.name}
                disabled={form.busy || cannotSaveKeys || (inUse && !unlocked)}
                editing={editing(row.name) && !cannotSaveKeys}
                error={form.errors[`secrets.${row.name}`]}
                key={row.name}
                onChange={(value) => { setKeys((current) => ({ ...current, [row.name]: value })); form.clear(`secrets.${row.name}`); }}
                onReplace={row.source === "none" ? undefined : () => { setAsked(row.name); setReplacing(together ? rows.map(({ name }) => name) : [...replacing, row.name]); }}
                required={together}
                row={row}
                value={keys[row.name] ?? ""}
              />
            ))}
            {form.errors.secrets ? <p className="m-0 w-140 max-w-full text-ui text-cms-danger" role="alert">{form.errors.secrets}</p> : null}
          </div>
        ) : null}
        <SaveFailure busy={form.busy} failure={form.failure} onReload={() => void form.reload(reset)} />
        <div className="flex gap-2">
          <Button disabled={(payments ? !dirty : noKeys && cannotSaveKeys) || form.busy} type="submit" variant="primary">{form.busy ? "Saving…" : "Save payments"}</Button>
          {dirty || replacing.length ? <CancelChanges disabled={form.busy} onCancel={() => { reset(); form.clear(...Object.keys(form.errors)); }} /> : null}
        </div>
        {inUse && !cannotSaveKeys ? (
          <div className="flex w-140 max-w-full flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-cms-lg border border-cms-danger-line px-4 py-3.5">
            <span className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5 text-ui">
              <span className="font-medium text-cms-text">Has a key leaked?</span>
              <span className="text-cms-subtle">Replace it now without pausing. Payments in progress will need checking by hand.</span>
            </span>
            <Button disabled={form.busy} onClick={() => emergency.show()} variant="danger-subtle">Replace keys now…</Button>
          </div>
        ) : null}
      </ConfigForm>
      <ConfirmDialog
        confirmLabel="Pause payments"
        confirmVariant="primary"
        description="Shoppers can’t start a new payment until you resume. Payments already started carry on."
        onConfirm={() => void setPaused(true)}
        onOpenChange={(open) => !open && setConfirmPause(false)}
        open={confirmPause}
        title="Pause payments?"
      />
      <ReplaceKeysDialog
        key={`replace-${emergency.key}`}
        onClose={emergency.hide}
        onReplaced={() => { setKeys({}); setReplacing([]); }}
        open={emergency.open}
        rows={keyRows(config, providers.find(({ id }) => id === payments?.provider))}
        save={props.save}
      />
    </>
  );
}
