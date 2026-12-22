import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowLeftIcon, CaretRightIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import type { MembersView } from "@three-acts/authoring/agency";
import type { SiteAdministration } from "../../cms/backend-context";
import { MAX_FORM_FIELDS, MAX_FORMS, type SiteFormsPatch } from "../../cms/site-forms";
import { useSiteContent } from "../../hooks/use-site-content";
import { Button, ConfirmDialog, FormField, Input, Modal, Select, useToast } from "../atoms";
import { Toggle } from "../atoms/editor";
import { AddressList } from "./address-list";
import { contentFailure, type ContentFailure } from "./content-errors";
import { ContentStatus, SaveFailure } from "./content-status";
import { FieldEditor } from "./field-editor";
import { addressReach, addressSummary, applyAddresses, applyForm, canRoute, emptyForm, formDraft, formRows, isBuiltIn, questionTypes, withoutForm, type FormDraft, type FormRow, type Routing } from "./form-draft";

type Props = {
  administration: Pick<SiteAdministration, "content" | "members" | "slug">;
  onClose: () => void;
  onSaved: () => void;
};
type View = { kind: "form"; draft: FormDraft } | { kind: "addresses"; addresses: string[] };

const rowState = { on: "On", off: "Off", "built-in": "", undefined: "Set up in the website" };
const messages = (count: number) => `${count} ${count === 1 ? "message" : "messages"}`;

/** Where a site administrator decides what forms ask, and who hears about new messages. */
export default function FormsDialog({ administration: { content, members: loadMembers, slug }, onClose, onSaved }: Props) {
  const formId = useId();
  const toast = useToast();
  const { failure: loadFailure, reload, setValue: setSettings, value: settings } = useSiteContent(content.forms, "The forms couldn’t be loaded. Check your connection and try again.");
  const [members, setMembers] = useState<MembersView>();
  const [view, setView] = useState<View>();
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ContentFailure>();
  const [removing, setRemoving] = useState(false);
  const [leaving, setLeaving] = useState<"list" | "close">();
  const body = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);

  useEffect(() => {
    let current = true;
    // Without the member list the addresses still work. They just aren't labelled.
    loadMembers().then((next) => { if (current) setMembers(next); }, () => {});
    return () => { current = false; };
  }, [loadMembers]);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    body.current?.querySelector<HTMLElement>(view ? "form input, form button[role=combobox]" : "[data-first-row]")?.focus();
  }, [view]);

  const reach = (address: string) => addressReach(address, members, slug);
  const draft = view?.kind === "form" ? view.draft : undefined;
  const problems = draft && settings && checked ? applyForm(draft, settings).problems : {};
  const pendingProblem = checked && pending ? "Add this address or clear it before saving." : undefined;

  function show(next?: View) {
    moveFocus.current = true;
    setView(next);
    setDirty(false);
    setPending(false);
    setChecked(false);
    setFailure(undefined);
  }
  function change(next: Partial<FormDraft>) {
    if (draft) setView({ kind: "form", draft: { ...draft, ...next } });
    setDirty(true);
    setFailure(undefined);
  }
  function leave(to: "list" | "close") {
    if (busy) return;
    if (dirty || pending) setLeaving(to);
    else if (to === "close") onClose();
    else show();
  }

  async function send(patch: Omit<SiteFormsPatch, "expectedVersion">, title: string, description?: string) {
    if (!settings) return;
    setBusy(true);
    setFailure(undefined);
    try {
      setSettings(await content.updateForms({ expectedVersion: settings.version, ...patch }));
      toast.push({ tone: "success", title, description, duration: description ? 10_000 : 4000 });
      onSaved();
      show();
    } catch (error) {
      setFailure(contentFailure(error, "The form settings couldn’t be saved. Your changes are still here, so try again."));
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!settings || !view || busy) return;
    setChecked(true);
    const next = view.kind === "form" ? applyForm(view.draft, settings) : undefined;
    if (pending || (next && Object.keys(next.problems).length)) {
      requestAnimationFrame(() => body.current?.querySelector<HTMLElement>("[data-invalid] input, input[data-invalid]")?.focus());
      return;
    }
    if (view.kind === "addresses") {
      const change = applyAddresses(view.addresses, settings);
      if (change) void send(change, "Saved who gets an email");
      else show();
    } else if (next) {
      if (!next.definitions && !next.recipients) return show();
      const label = view.draft.label.trim();
      void send(
        { ...(next.recipients ? { recipients: next.recipients } : {}), ...(next.definitions ? { definitions: next.definitions } : {}) },
        view.draft.id ? `Saved “${label}”` : `Created “${label}”`,
        view.draft.id ? undefined : `Next, ask your developer to add it to the website with the form ID ${next.id}.`
      );
    }
  }

  const title = !view ? "Forms" : view.kind === "addresses" ? "Who gets an email" : view.draft.id ? view.draft.label || "Form" : "New form";
  return (
    <Modal
      className="w-160"
      footer={view ? <>
        <Button disabled={busy} onClick={() => leave("list")}>Cancel</Button>
        <Button disabled={busy || (!dirty && !pending && !(draft && !draft.id))} form={formId} type="submit" variant="primary">
          {busy ? "Saving…" : draft && !draft.id ? "Create form" : "Save changes"}
        </Button>
      </> : undefined}
      onClose={() => leave("close")}
      open
      title={title}
    >
      <div ref={body}>
        {failure ? <SaveFailure failure={failure} onReload={() => { show(); reload(); }} /> : null}
        {!settings ? <ContentStatus failure={loadFailure} label="Loading forms…" onRetry={reload} /> : !view ? (
          <FormList
            onAddresses={() => show({ kind: "addresses", addresses: settings.recipients.default })}
            onNew={() => show({ kind: "form", draft: emptyForm() })}
            onOpen={(row) => show({ kind: "form", draft: formDraft(row, settings) })}
            outside={settings.environmentInbox === true}
            recipients={settings.recipients}
            rows={formRows(settings)}
          />
        ) : (
          <form aria-busy={busy || undefined} id={formId} noValidate onSubmit={save}>
            <div className="-mx-2 mb-2 flex justify-between">
              <Button disabled={busy} onClick={() => leave("list")} variant="ghost"><ArrowLeftIcon aria-hidden="true" size={13} /> All forms</Button>
              {draft?.defined && draft.id ? (
                <Button disabled={busy} onClick={() => setRemoving(true)} variant="ghost"><TrashIcon aria-hidden="true" size={13} /> Remove form</Button>
              ) : null}
            </div>
            {view.kind === "addresses" ? (
              <>
                <p className="m-0 mb-3 text-cms-muted">
                  {settings.environmentInbox ? "Your developer chose who gets an email, outside Source, so those addresses aren’t listed here. The addresses you save here replace them for every form."
                    : "These people get an email when someone sends any form, unless you choose other addresses for that form."}
                </p>
                <AddressList
                  addresses={view.addresses} disabled={busy} error={pendingProblem} label="Email addresses"
                  onChange={(addresses) => { setView({ kind: "addresses", addresses }); setDirty(true); setFailure(undefined); }}
                  onPending={setPending} reach={reach}
                />
              </>
            ) : draft ? (
              <>
                {draft.defined ? (
                  <>
                    <FormField error={problems.label} label="Name" required>
                      <Input disabled={busy} onValueChange={(label) => change({ label })} placeholder="Request a quote" value={draft.label} />
                    </FormField>
                    <FormField description="When it’s off, your website can’t send this form. Earlier messages stay." inline label="Accept new messages">
                      <Toggle checked={draft.enabled} disabled={busy} onChange={(enabled) => change({ enabled })} />
                    </FormField>
                    <fieldset className="m-0 mb-4 min-w-0 border-0 p-0">
                      <legend className="mb-1 p-0 font-medium text-cms-muted">Questions</legend>
                      <p className="m-0 mb-2 text-cms-subtle">Every form also needs the visitor’s email address. Their name is optional.</p>
                      <FieldEditor
                        canRequire={() => true} defaultType="text" disabled={busy} fields={draft.fields} max={MAX_FORM_FIELDS} noun="question"
                        onChange={(fields) => change({ fields })}
                        onRemove={({ uid }) => change({ fields: draft.fields.filter((field) => field.uid !== uid) })}
                        problems={problems} types={questionTypes}
                      />
                      {draft.id ? <p className="m-0 mt-2 text-cms-subtle">If the form on your website doesn’t match these questions, its messages are refused. Ask your developer to update it. The form ID is <code className="font-mono wrap-anywhere">{draft.id}</code>.</p> : null}
                    </fieldset>
                  </>
                ) : (
                  <p className="m-0 mb-4 text-cms-muted">
                    {isBuiltIn(draft.id) ? "This form’s questions are part of your website." : "Your website sends this form itself, so its questions are set there. Messages are kept exactly as they’re sent."}{settings.environmentInbox ? "" : " You can choose who gets an email."}
                  </p>
                )}
                {settings.environmentInbox && canRoute(draft.id) ? (
                  // One form's addresses would replace the developer's for every form, leaving the others with none.
                  <p className="m-0 text-cms-muted">Your developer chose who gets an email, outside Source. Forms they didn’t include don’t send one. To choose addresses for this form, first save the usual ones under “Who gets an email”.</p>
                ) : canRoute(draft.id) ? (
                  <fieldset className="m-0 grid min-w-0 gap-2 border-0 p-0">
                    <legend className="mb-1 p-0 font-medium text-cms-muted">Send an email to</legend>
                    <Select
                      ariaLabel="Send an email to"
                      disabled={busy}
                      onValueChange={(routing) => { setPending(false); change({ routing: routing as Routing }); }}
                      options={[
                        { value: "default", label: `The usual addresses (${addressSummary(settings.recipients.default)})` },
                        { value: "own", label: "Other addresses for this form" },
                        { value: "none", label: "Nobody. Messages only appear here" }
                      ]}
                      value={draft.routing}
                    />
                    {draft.routing === "own" ? (
                      <AddressList addresses={draft.addresses} disabled={busy} error={pendingProblem ?? problems.addresses} label="Email addresses for this form" onChange={(addresses) => change({ addresses })} onPending={setPending} reach={reach} />
                    ) : null}
                  </fieldset>
                ) : <p className="m-0 text-cms-muted">Emails about these forms go to the usual addresses.</p>}
              </>
            ) : null}
          </form>
        )}
      </div>
      <ConfirmDialog
        confirmLabel="Remove"
        description="Its questions and its own email addresses are removed. Earlier messages stay. If your website still sends this form, messages are kept as they arrive, without being checked. To stop messages, turn the form off instead."
        onConfirm={() => { if (draft && settings) void send(withoutForm(draft.id, settings), `Removed “${draft.label}”`); }}
        onOpenChange={setRemoving}
        open={removing}
        title={`Remove the form “${draft?.label ?? ""}”?`}
      />
      <ConfirmDialog
        cancelLabel="Keep editing"
        confirmLabel="Discard changes"
        description="What you changed here hasn’t been saved."
        onConfirm={() => leaving === "close" ? onClose() : show()}
        onOpenChange={(open) => { if (!open) setLeaving(undefined); }}
        open={leaving !== undefined}
        title="Discard your changes?"
      />
    </Modal>
  );
}

function FormList({ onAddresses, onNew, onOpen, outside, recipients, rows }: {
  onAddresses: () => void;
  onNew: () => void;
  onOpen: (row: FormRow) => void;
  /** The developer set the addresses up elsewhere, so they can't be listed. */
  outside: boolean;
  recipients: { default: string[]; forms: Record<string, string[]> };
  rows: FormRow[];
}) {
  const defined = rows.filter(({ state }) => state === "on" || state === "off").length;
  return (
    <div className="grid gap-4">
      <section className="grid gap-2">
        <h3 className="m-0 font-medium text-cms-muted">Who gets an email</h3>
        <Button className="h-control w-full justify-between" data-first-row="" onClick={onAddresses}>
          <span className="min-w-0 truncate">{outside ? "Set up by your developer" : addressSummary(recipients.default)}</span>
          <CaretRightIcon aria-hidden="true" className="shrink-0 text-cms-subtle" size={12} />
        </Button>
        {outside ? <p className="m-0 text-cms-subtle">These addresses were set up outside Source. Saving addresses here replaces them for every form.</p>
          : recipients.default.length ? null : <p className="m-0 text-cms-subtle">New messages wait here until someone opens them. Add an address to hear about them by email.</p>}
      </section>
      <section className="grid gap-2">
        <h3 className="m-0 font-medium text-cms-muted">Forms on this website</h3>
        <ul className="m-0 grid list-none gap-1 p-0">
          {rows.map((row) => (
            <li key={row.id}>
              <Button className="h-control w-full justify-between" onClick={() => onOpen(row)}>
                <span className="min-w-0 truncate">{row.label}</span>
                <span className="flex shrink-0 items-center gap-2 font-normal text-cms-subtle">
                  {[rowState[row.state], recipients.forms[row.id]?.length === 0 ? "No emails" : "", messages(row.count)].filter(Boolean).join(" · ")}
                  <CaretRightIcon aria-hidden="true" size={12} />
                </span>
              </Button>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2">
          <Button disabled={defined >= MAX_FORMS} onClick={onNew} variant="primary"><PlusIcon aria-hidden="true" size={13} /> New form</Button>
          {defined >= MAX_FORMS ? <span className="text-cms-subtle">This site has the most forms allowed ({MAX_FORMS}).</span> : null}
        </div>
      </section>
    </div>
  );
}
