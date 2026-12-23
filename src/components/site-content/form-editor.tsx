import { useEffect, useMemo, useState } from "react";
import { LockIcon } from "@phosphor-icons/react";
import type { SiteAdministration } from "../../cms/backend-context";
import { MAX_FORM_FIELDS } from "../../cms/site-forms";
import type { CmsCollectionSummary, CmsRecord } from "../../cms/types";
import { useAddressReach } from "../../hooks/use-address-reach";
import { useSiteContent } from "../../hooks/use-site-content";
import { canBecome, type FieldDraft } from "../../lib/field-drafts";
import { useNavigationGuard, useReportSaving } from "../../workspace/navigation";
import { eyebrowClass, FormField, Input, Select, useToast } from "../atoms";
import { Toggle } from "../atoms/editor";
import { TypeIcon } from "../editor/field-type-icon";
import { FieldBuilder } from "../field-builder/field-builder";
import type { FieldTypeOption } from "../field-builder/field-types";
import { answersByQuestion, answerValues, askedQuestions } from "../forms/answers";
import { AddressList } from "./address-list";
import { contentFailure } from "./content-errors";
import { ContentStatus } from "./content-status";
import { EditorScreen } from "./editor-screen";
import { applyForm, canRoute, emptyForm, formDraft, formRows, questionTypes, type FormDraft, type Routing } from "./form-draft";
import { FormPreview } from "./form-preview";
import { useFailureToast } from "./use-failure-toast";

type FormEditorProps = {
  administration: Pick<SiteAdministration, "content" | "members" | "slug">;
  /** The site's form submissions, for what its fields are called. */
  collection: CmsCollectionSummary;
  /** The form to change, or undefined to make one. */
  id?: string;
  /** What this form has received. */
  messages: readonly CmsRecord[];
  onClose: () => void;
  /** The site's forms changed. `opened` is one just created, to show next. */
  onSaved: (opened?: string) => void;
};

/** Makes a form or changes one: its questions and who hears about it, beside the form a visitor fills in. */
export default function FormEditor({ administration, collection, id, messages, onClose, onSaved }: FormEditorProps) {
  const { content } = administration;
  const toast = useToast();
  const problem = useFailureToast();
  const reach = useAddressReach(administration);
  const { guard, setSettingsDirty } = useNavigationGuard();
  const { failure: loadFailure, reload, setValue: setSettings, value: settings } = useSiteContent(content.forms, "The forms couldn’t be loaded. Check your connection and try again.");
  const [edited, setEdited] = useState<FormDraft>();
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  useReportSaving(busy);
  const answers = useMemo(() => answersByQuestion(messages), [messages]);
  const asked = useMemo(() => askedQuestions(collection, messages), [collection, messages]);

  const row = settings && formRows(settings).find((entry) => entry.id === id);
  const initial = settings && row ? formDraft(row, settings) : emptyForm();
  const draft = edited ?? initial;
  const next = settings && applyForm(draft, settings);
  const before = settings && applyForm(initial, settings);
  // Typing can start before the settings arrive, and leaving then would lose it too.
  const dirty = edited !== undefined && (!settings || JSON.stringify([next?.definitions, next?.recipients, draft.typed]) !== JSON.stringify([before?.definitions, before?.recipients, ""]));
  const problems = checked && next ? next.problems : {};
  const label = draft.label.trim();

  useEffect(() => {
    setSettingsDirty(dirty, "What you changed here hasn’t been saved.");
    return () => setSettingsDirty(false);
  }, [dirty, setSettingsDirty]);

  const change = (part: Partial<FormDraft>) => setEdited({ ...draft, ...part });

  function loadLatest() {
    setEdited(undefined);
    setChecked(false);
    reload();
  }

  async function send() {
    if (!settings || !next) return;
    const { definitions, id: savedId, recipients } = next;
    setBusy(true);
    try {
      setSettings(await content.updateForms({ expectedVersion: settings.version, ...(definitions ? { definitions } : {}), ...(recipients ? { recipients } : {}) }));
    } catch (error) {
      setBusy(false);
      problem.show(id ? `Couldn’t save “${label}”` : `Couldn’t create “${label}”`, contentFailure(error, "Your changes are still here. Check your connection and try again."), { title: "Someone else changed the forms", load: loadLatest });
      return;
    }
    setSettingsDirty(false);
    if (id) toast.push({ tone: "success", title: `Saved “${label}”`, duration: 4000 });
    else toast.push({ tone: "success", title: `Created “${label}”`, description: "Ask your developer to add it to the site.", actions: [{ label: "Copy form ID", onClick: () => void copyId(savedId) }], duration: 12_000 });
    onSaved(id ? undefined : savedId);
  }

  async function copyId(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.push({ tone: "success", title: "Form ID copied", duration: 3000 });
    } catch {
      toast.push({ tone: "error", title: "Couldn’t copy the form ID", description: `It’s ${value}.` });
    }
  }

  function submit() {
    setChecked(true);
    if (!next || Object.keys(next.problems).length) return false;
    void send();
    return true;
  }

  // A question people have answered keeps those answers, so its type can only change where they still fit.
  function allowsType({ key, uid }: FieldDraft, type: string) {
    const given = answers.get(key);
    return !given || canBecome(initial.fields.find((field) => field.uid === uid)?.type, type, answerValues(given));
  }

  const missing = settings && id && !row;
  const questions = draft.defined ? draft.fields : asked;

  return (
    <EditorScreen
      busy={busy}
      canSubmit={Boolean(settings) && !missing && (!id || dirty)}
      onCancel={() => guard(onClose)}
      onSubmit={submit}
      preview={<FormPreview emailRequired={draft.defined} questions={questions} />}
      status={missing ? <ContentStatus failure={{ final: true, message: "This form has been deleted." }} label="" onRetry={reload} />
        : settings || (!id && !loadFailure) ? undefined : <ContentStatus failure={loadFailure} label="Loading the form…" onRetry={reload} />}
      submitLabel={id ? "Save changes" : "Create form"}
      title={id ? `Edit ${row?.label ?? "form"}` : "New form"}
    >
      <FormField error={problems.label} label="Name" required={draft.defined}>
        {draft.defined
          ? <Input autoFocus={!id} disabled={busy} onValueChange={(value) => change({ label: value })} placeholder="Request a quote" value={draft.label} />
          : <Input disabled trailing={<LockIcon aria-hidden="true" className="shrink-0 text-cms-muted" size={13} />} value={draft.label} />}
      </FormField>
      <fieldset className="m-0 mb-4 min-w-0 border-0 p-0">
        <legend className="mb-1 p-0 text-ui font-medium text-cms-muted">Questions</legend>
        <p className="m-0 mb-2 text-ui text-cms-subtle">{draft.defined ? "Name and email are always asked." : "Set up in your website. Ask your developer to change them."}</p>
        {draft.defined ? (
          <FieldBuilder
            allowsType={allowsType}
            disabled={busy}
            fields={draft.fields}
            keepsChoices={answers.size > 0}
            max={MAX_FORM_FIELDS}
            noun="question"
            onChange={(fields) => change({ fields })}
            onDelete={({ uid }) => change({ fields: draft.fields.filter((field) => field.uid !== uid) })}
            problems={problems}
            types={questionTypes}
          />
        ) : <WebsiteQuestions questions={asked} />}
      </fieldset>
      {canRoute(draft.id) ? (
        <section aria-label="Email notifications" className="mb-4">
          <h3 className={`${eyebrowClass} m-0 mb-2`}>Notifications</h3>
          {settings?.environmentInbox ? (
            // One form's addresses would replace the developer's for every form, leaving the others with none.
            <p className="m-0 text-ui text-cms-muted">Your developer chose who gets an email, outside Source. Add default email recipients first if you want to choose for this form.</p>
          ) : (
            <FormField className="mb-0" label="Send an email to">
              <Select
                disabled={busy}
                onValueChange={(routing) => change({ routing: routing as Routing })}
                options={[
                  { value: "default", label: "Default recipients" },
                  { value: "own", label: "Other addresses" },
                  { value: "none", label: "No one" }
                ]}
                size="sm"
                value={draft.routing}
              />
            </FormField>
          )}
          {draft.routing === "default" && settings && !settings.environmentInbox && !settings.recipients.default.length
            ? <p className="m-0 mt-1 text-ui text-cms-subtle">There are no default recipients yet, so no one gets an email.</p> : null}
          {draft.routing === "own" ? (
            <AddressList addresses={draft.addresses} disabled={busy} error={problems.addresses} label="Email addresses for this form" onChange={change} reach={reach} typed={draft.typed} />
          ) : null}
        </section>
      ) : null}
      {draft.defined ? (
        <FormField description="When it’s off, your website can’t send this form." inline label={<span className="text-cms-text">Accept new messages</span>}>
          <Toggle checked={draft.enabled} disabled={busy} onChange={(enabled) => change({ enabled })} />
        </FormField>
      ) : null}
    </EditorScreen>
  );
}

const websiteTypes: FieldTypeOption[] = [...questionTypes, { value: "number", label: "Number", icon: "number" }, { value: "file", label: "File", icon: "file" }];

/** The questions of a form set up in the website, which can only change there. */
function WebsiteQuestions({ questions }: { questions: FieldDraft[] }) {
  if (!questions.length) return null;
  return (
    <ul aria-label="Questions" className="m-0 list-none divide-y divide-cms-line rounded-cms border border-cms-line bg-cms-surface p-0">
      {questions.map(({ label, type, uid }) => {
        const { icon, label: typeLabel } = websiteTypes.find(({ value }) => value === type) ?? websiteTypes[0];
        return (
          <li className="flex h-10.25 items-center gap-2 px-2 text-ui font-medium text-cms-muted" key={uid}>
            <span className="grid h-6 w-9 shrink-0 place-items-center rounded-cms-sm border border-cms-line bg-cms-raised"><TypeIcon name={icon} /></span>
            <span className="min-w-0 truncate">{label}<span className="sr-only">, {typeLabel}</span></span>
          </li>
        );
      })}
    </ul>
  );
}
