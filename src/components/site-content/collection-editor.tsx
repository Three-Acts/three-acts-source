import { useEffect, useState } from "react";
import { useCmsBackend, type SiteAdministration } from "../../cms/backend-context";
import { MAX_FIELDS, type SchemaCollection } from "../../cms/site-schema";
import type { CmsRecord } from "../../cms/types";
import { useSiteContent } from "../../hooks/use-site-content";
import { canBecome, fieldValues, type FieldDraft } from "../../lib/field-drafts";
import { useNavigationGuard, useReportSaving } from "../../workspace/navigation";
import { ConfirmDialog, FormField, Input, Select, useToast } from "../atoms";
import { Toggle } from "../atoms/editor";
import { FieldBuilder } from "../field-builder/field-builder";
import { FieldProblem } from "../field-builder/field-problem";
import { applyDraft, collectionDraft, emptyCollection, fieldTypes, type CollectionDraft } from "./collection-draft";
import { contentFailure } from "./content-errors";
import { ContentStatus } from "./content-status";
import { EditorScreen } from "./editor-screen";
import { ItemPreview } from "./item-preview";
import { useFailureToast } from "./use-failure-toast";

type CollectionEditorProps = {
  content: SiteAdministration["content"];
  /** The collection to change, or undefined to make one. */
  id?: string;
  /** Names the website's own collections already use. */
  taken: readonly string[];
  onClose: () => void;
  /** The site's collections changed. `opened` is one just created, to show next. */
  onSaved: (opened?: string) => void;
  /** A field was deleted, which is saved at once. The editor stays open. */
  onFieldsChanged: () => void;
};

const CHANGED = "Someone else changed this collection";

/** Makes a collection or changes one: its name and fields, beside the item editor they produce. */
export default function CollectionEditor({ content, id, onClose, onFieldsChanged, onSaved, taken }: CollectionEditorProps) {
  const toast = useToast();
  const problem = useFailureToast();
  const { data } = useCmsBackend();
  const { guard, setSettingsDirty } = useNavigationGuard();
  const { failure: loadFailure, reload, setValue: setSchema, value: schema } = useSiteContent(content.schema, "The collections couldn’t be loaded. Check your connection and try again.");
  const [edited, setEdited] = useState<CollectionDraft>();
  const [items, setItems] = useState<CmsRecord[]>();
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  useReportSaving(busy);
  const [deleting, setDeleting] = useState<FieldDraft>();

  // What the items hold decides which changes are safe. Without them the API still checks.
  useEffect(() => {
    if (!id) return;
    let current = true;
    data.listRecords(id).then(({ records }) => { if (current) setItems(records); }, () => {});
    return () => { current = false; };
  }, [data, id, schema?.version]);

  const collections = schema?.collections ?? [];
  const original = collections.find((collection) => collection.id === id);
  const initial = original ? collectionDraft(original) : emptyCollection();
  const draft = edited ?? initial;
  const { collections: next, problems: found, saved } = applyDraft(draft, collections, { items: items && ((key) => fieldValues(items, key)), taken });
  const dirty = edited !== undefined && JSON.stringify(saved) !== JSON.stringify(applyDraft(initial, collections).saved);
  // A field that can't be required says so as soon as its switch is on; the rest waits for a save.
  const problems = checked ? found : Object.fromEntries(Object.entries(found).filter(([place]) => place.endsWith(".required")));

  useEffect(() => {
    setSettingsDirty(dirty, "What you changed in this collection hasn’t been saved.");
    return () => setSettingsDirty(false);
  }, [dirty, setSettingsDirty]);

  const change = (part: Partial<CollectionDraft>) => setEdited({ ...draft, ...part });

  function loadLatest() {
    setEdited(undefined);
    setChecked(false);
    reload();
  }

  async function send(version: number) {
    setBusy(true);
    try {
      setSchema(await content.updateSchema(version, next));
    } catch (error) {
      setBusy(false);
      problem.show(id ? `Couldn’t save “${saved.label}”` : `Couldn’t create “${saved.label}”`, contentFailure(error, "Your changes are still here. Check your connection and try again."), { title: CHANGED, load: loadLatest });
      return;
    }
    setSettingsDirty(false);
    toast.push({ tone: "success", title: id ? `Saved “${saved.label}”` : `Created “${saved.label}”`, duration: 4000 });
    onSaved(id ? undefined : saved.id);
  }

  function submit() {
    setChecked(true);
    if (Object.keys(found).length) return false;
    if (schema) void send(schema.version);
    return true;
  }

  async function deleteField({ key, label }: FieldDraft) {
    if (!schema || !id) return;
    setBusy(true);
    try {
      setSchema(await content.removeFromSchema({ kind: "field", collectionId: id, fieldKey: key, expectedVersion: schema.version }));
      // Other changes on the screen stay, still unsaved.
      setEdited((current) => current && { ...current, fields: current.fields.filter((field) => field.key !== key) });
      problem.clear();
      toast.push({ tone: "success", title: `Deleted “${label}”`, duration: 4000 });
      onFieldsChanged();
    } catch (error) {
      problem.show(`Couldn’t delete “${label}”`, contentFailure(error, "Check your connection and try again."), { title: CHANGED, load: loadLatest });
    } finally {
      setBusy(false);
    }
  }

  const savedField = (key: string) => original?.fields.find((field) => field.key === key);
  const title = id ? `Edit ${original?.label ?? "collection"}` : "New collection";
  const missing = schema && id && !original;

  return (
    <>
      <EditorScreen
        busy={busy}
        canSubmit={Boolean(schema) && !missing && (!id || dirty)}
        onCancel={() => guard(onClose)}
        onSubmit={submit}
        preview={<ItemPreview saved={saved} uids={draft.fields.map(({ uid }) => uid)} />}
        status={missing ? <ContentStatus failure={{ final: true, message: "This collection has been deleted." }} label="" onRetry={reload} />
          : schema || (!id && !loadFailure) ? undefined : <ContentStatus failure={loadFailure} label="Loading the collection…" onRetry={reload} />}
        submitLabel={id ? "Save changes" : "Create collection"}
        title={title}
      >
        <FormField error={problems.label} label="Name" required>
          <Input autoFocus={!id} disabled={busy} onValueChange={(label) => change({ label })} placeholder="Team members" value={draft.label} />
        </FormField>
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="mb-1 p-0 text-ui font-medium text-cms-muted">Fields</legend>
          <p className="m-0 mb-2 text-ui text-cms-subtle">Every item already has a title and a web address.</p>
          <FieldBuilder
            // There is nothing to link to until the site has a collection of its own.
            allowsType={(field, type) => !field.key ? type !== "reference" || collections.length > 0 : canBecome(initial.fields.find(({ key }) => key === field.key)?.type, type, items && fieldValues(items, field.key))}
            asksToDelete={({ key }) => Boolean(key)}
            describable
            disabled={busy}
            extra={(field, update) => field.type === "reference" ? (
              <LinkSettings collections={collections} disabled={busy || Boolean(field.key)} field={field} problem={problems[`${field.uid}.collectionId`]} update={update} />
            ) : null}
            fields={draft.fields}
            keepsChoices
            max={MAX_FIELDS}
            noun="field"
            onChange={(fields) => change({ fields })}
            onDelete={(field) => field.key ? setDeleting({ ...field, label: savedField(field.key)?.label ?? field.label }) : change({ fields: draft.fields.filter(({ uid }) => uid !== field.uid) })}
            problems={problems}
            types={fieldTypes}
          />
        </fieldset>
      </EditorScreen>
      <ConfirmDialog
        description={`“${deleting?.label}” will disappear from every item in ${original?.label}, and your website can no longer show it. You can only delete a field that’s empty in every item. This can’t be undone.`}
        onConfirm={() => { if (deleting) void deleteField(deleting); }}
        onOpenChange={(open) => { if (!open) setDeleting(undefined); }}
        open={deleting !== undefined}
        title={`Delete the field “${deleting?.label}”?`}
      />
    </>
  );
}

type LinkSettingsProps = {
  collections: SchemaCollection[];
  disabled: boolean;
  field: FieldDraft;
  problem?: string;
  update: (change: Partial<FieldDraft>) => void;
};

/** Which collection a field links to, and how many of its items. Items hold those links once it's saved, so then it stays. */
function LinkSettings({ collections, disabled, field, problem, update }: LinkSettingsProps) {
  const choices = collections.map(({ id, label }) => ({ value: id, label }));
  return (
    <div className="grid gap-1">
      <div className="flex items-center gap-3 whitespace-nowrap">
        <Select
          ariaLabel="Collection to link to"
          className={problem ? "w-60 border-cms-danger" : "w-60"}
          disabled={disabled}
          onValueChange={(collectionId) => update({ collectionId })}
          options={[{ value: "", label: "Choose a collection…", placeholder: true }, ...choices]}
          size="sm"
          value={field.collectionId ?? ""}
        />
        <Toggle checked={field.cardinality === "multiple"} disabled={disabled} label="Allow more than one" onChange={(many) => update({ cardinality: many ? "multiple" : undefined })} />
      </div>
      {problem ? <FieldProblem>{problem}</FieldProblem> : null}
    </div>
  );
}
