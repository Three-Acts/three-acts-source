import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowLeftIcon, CaretRightIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import type { SiteAdministration } from "../../cms/backend-context";
import { MAX_COLLECTIONS, MAX_FIELDS, type SchemaRemovalTarget, type SiteSchema } from "../../cms/site-schema";
import type { FieldDraft } from "../../lib/field-drafts";
import { useSiteContent } from "../../hooks/use-site-content";
import { Button, Checkbox, ConfirmDialog, FormField, Input, Modal, Select, useToast } from "../atoms";
import { applyDraft, collectionDraft, emptyCollection, fieldTypes, type CollectionDraft } from "./collection-draft";
import { contentFailure, type ContentFailure } from "./content-errors";
import { ContentStatus, SaveFailure } from "./content-status";
import { FieldEditor } from "./field-editor";

type Props = {
  content: SiteAdministration["content"];
  onClose: () => void;
  /** The site's collections changed. `opened` is one just created, to show next. */
  onSaved: (opened?: string) => void;
};
type Removal = { title: string; description: string; label: string; send: SchemaRemovalTarget };

/** Where an agency administrator decides what content a site holds. */
export default function CollectionsDialog({ content, onClose, onSaved }: Props) {
  const formId = useId();
  const toast = useToast();
  const { failure: loadFailure, reload, setValue: setSchema, value: schema } = useSiteContent(content.schema, "The collections couldn’t be loaded. Check your connection and try again.");
  const [draft, setDraft] = useState<CollectionDraft>();
  const [dirty, setDirty] = useState(false);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ContentFailure>();
  const [removal, setRemoval] = useState<Removal>();
  const [leaving, setLeaving] = useState<"list" | "close">();
  const body = useRef<HTMLDivElement>(null);
  const editing = draft !== undefined;
  // The control that was used is gone, so focus goes to where the next step starts.
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    body.current?.querySelector<HTMLElement>(editing ? "input" : "[data-new-collection]")?.focus();
  }, [editing]);

  const collections = schema?.collections ?? [];
  const problems = draft && checked ? applyDraft(draft, collections).problems : {};

  function show(next?: CollectionDraft) {
    setDraft(next);
    setDirty(false);
    setChecked(false);
    setFailure(undefined);
    moveFocus.current = true;
  }
  function change(next: Partial<CollectionDraft>) {
    if (draft) setDraft({ ...draft, ...next });
    setDirty(true);
    setFailure(undefined);
  }
  function leave(to: "list" | "close") {
    if (busy) return;
    if (dirty) setLeaving(to);
    else if (to === "close") onClose();
    else show();
  }
  function loadLatest() {
    show();
    reload();
  }

  async function run(work: () => Promise<SiteSchema>, fallback: string): Promise<SiteSchema | undefined> {
    setBusy(true);
    setFailure(undefined);
    try {
      const next = await work();
      setSchema(next);
      return next;
    } catch (error) {
      setFailure(contentFailure(error, fallback));
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || !schema || busy) return;
    const next = applyDraft(draft, collections);
    setChecked(true);
    if (Object.keys(next.problems).length) {
      requestAnimationFrame(() => body.current?.querySelector<HTMLElement>("[data-invalid] input, input[data-invalid]")?.focus());
      return;
    }
    if (!await run(() => content.updateSchema(schema.version, next.collections), "The collection couldn’t be saved. Your changes are still here, so try again.")) return;
    toast.push({ tone: "success", title: draft.id ? `Saved “${draft.label.trim()}”` : `Created “${draft.label.trim()}”`, duration: 4000 });
    onSaved(draft.id ? undefined : next.id);
    onClose();
  }

  async function remove({ send, label }: Removal) {
    if (!schema) return;
    const saved = await run(() => content.removeFromSchema({ ...send, expectedVersion: schema.version }), "It couldn’t be removed. Check your connection and try again.");
    if (!saved) return;
    toast.push({ tone: "success", title: `Removed “${label}”`, duration: 4000 });
    onSaved();
    if (send.kind === "collection") show();
    // Other unsaved changes in the collection stay.
    else setDraft((current) => current && { ...current, fields: current.fields.filter(({ key }) => key !== send.fieldKey) });
  }

  function removeField(field: FieldDraft) {
    if (!draft) return;
    if (!field.key) return change({ fields: draft.fields.filter(({ uid }) => uid !== field.uid) });
    const label = savedLabel(collections, draft.id, field.key) ?? field.label;
    setRemoval({
      label, title: `Remove the field “${label}”?`,
      description: `“${label}” will disappear from every item in ${draft.label.trim() || "this collection"}, and your website can no longer show it. You can only remove a field that’s empty in every item. This can’t be undone.`,
      send: { kind: "field", collectionId: draft.id, fieldKey: field.key }
    });
  }

  const title = !draft ? "Collections" : draft.id ? `Edit ${savedLabel(collections, draft.id) ?? "collection"}` : "New collection";
  return (
    <Modal
      className="w-160"
      footer={draft ? <>
        <Button disabled={busy} onClick={() => leave("list")}>Cancel</Button>
        <Button disabled={busy || (Boolean(draft.id) && !dirty)} form={formId} type="submit" variant="primary">
          {busy ? "Saving…" : draft.id ? "Save changes" : "Create collection"}
        </Button>
      </> : undefined}
      onClose={() => leave("close")}
      open
      title={title}
    >
      <div ref={body}>
        {failure ? <SaveFailure failure={failure} onReload={loadLatest} /> : null}
        {!schema ? <ContentStatus failure={loadFailure} label="Loading collections…" onRetry={reload} /> : !draft ? (
          <div className="grid gap-3">
            <p className="m-0 text-cms-muted">
              {collections.length ? "Each collection holds one kind of content, such as team members or events." : "A collection holds one kind of content, such as team members or events. Create one, choose what each item needs, then start adding items."}
            </p>
            {collections.length ? (
              <ul className="m-0 grid list-none gap-1 p-0">
                {collections.map((collection) => (
                  <li key={collection.id}>
                    <Button className="h-control w-full justify-between" onClick={() => show(collectionDraft(collection))}>
                      <span className="min-w-0 truncate">{collection.label}</span>
                      <span className="flex shrink-0 items-center gap-2 font-normal text-cms-subtle">
                        {count(collection.fields.length, "field")} <CaretRightIcon aria-hidden="true" size={12} />
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="flex items-center gap-2">
              <Button data-new-collection="" disabled={collections.length >= MAX_COLLECTIONS} onClick={() => show(emptyCollection())} variant="primary">
                <PlusIcon aria-hidden="true" size={13} /> New collection
              </Button>
              {collections.length >= MAX_COLLECTIONS ? <span className="text-cms-subtle">This site has the most collections allowed ({MAX_COLLECTIONS}).</span> : null}
            </div>
          </div>
        ) : (
          <form aria-busy={busy || undefined} id={formId} noValidate onSubmit={(event) => void save(event)}>
            <div className="-mx-2 mb-2 flex justify-between">
              <Button disabled={busy} onClick={() => leave("list")} variant="ghost"><ArrowLeftIcon aria-hidden="true" size={13} /> All collections</Button>
              {draft.id ? (
                <Button disabled={busy} onClick={() => {
                  const label = savedLabel(collections, draft.id) ?? draft.label;
                  setRemoval({
                    label, title: `Remove the collection “${label}”?`,
                    description: `The collection and its ${count(draft.fields.filter(({ key }) => key).length, "field")} will be removed, and pages that list ${label} will have nothing to show. You can only remove a collection with no items in it. This can’t be undone.`,
                    send: { kind: "collection", collectionId: draft.id }
                  });
                }} variant="ghost"><TrashIcon aria-hidden="true" size={13} /> Remove collection</Button>
              ) : null}
            </div>
            <FormField error={problems.label} label="Name" required>
              <Input disabled={busy} onValueChange={(label) => change({ label })} placeholder="Team members" value={draft.label} />
            </FormField>
            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend className="mb-1 p-0 font-medium text-cms-muted">Fields</legend>
              <p className="m-0 mb-2 text-cms-subtle">Every item already has a title and a web address. Add what else it needs.</p>
              <FieldEditor
                canRequire={(field) => !draft.id && !field.key}
                defaultType="text"
                disabled={busy}
                extra={(field, update) => field.type === "reference" ? (
                  <ReferenceSettings collections={collections} disabled={busy} field={field} update={update} />
                ) : null}
                fields={draft.fields}
                keepSaved
                max={MAX_FIELDS}
                noun="field"
                onChange={(fields) => change({ fields })}
                onRemove={removeField}
                problems={problems}
                types={collections.length ? fieldTypes : fieldTypes.filter(({ value }) => value !== "reference")}
              />
            </fieldset>
          </form>
        )}
      </div>
      <ConfirmDialog
        confirmLabel="Remove"
        description={removal?.description ?? ""}
        onConfirm={() => { if (removal) void remove(removal); }}
        onOpenChange={(open) => { if (!open) setRemoval(undefined); }}
        open={removal !== undefined}
        title={removal?.title ?? ""}
      />
      <ConfirmDialog
        cancelLabel="Keep editing"
        confirmLabel="Discard changes"
        description="What you changed in this collection hasn’t been saved."
        onConfirm={() => leaving === "close" ? onClose() : show()}
        onOpenChange={(open) => { if (!open) setLeaving(undefined); }}
        open={leaving !== undefined}
        title="Discard your changes?"
      />
    </Modal>
  );
}

function ReferenceSettings({ collections, disabled, field, update }: { collections: SiteSchema["collections"]; disabled: boolean; field: FieldDraft; update: (change: Partial<FieldDraft>) => void }) {
  const target = collections.find(({ id }) => id === field.collectionId);
  if (field.key) return <p className="m-0 text-cms-subtle">Links to {field.cardinality === "multiple" ? "one or more items" : "one item"} in {target?.label ?? "a collection"}.</p>;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Select
        ariaLabel="Collection to link to"
        className="w-56"
        disabled={disabled}
        onValueChange={(collectionId) => update({ collectionId })}
        options={[{ value: "", label: "Choose a collection…", placeholder: true }, ...collections.map(({ id, label }) => ({ value: id, label }))]}
        value={field.collectionId ?? ""}
      />
      <label className="flex items-center gap-2 text-cms-muted">
        <Checkbox ariaLabel="Allow more than one item" checked={field.cardinality === "multiple"} disabled={disabled} onChange={(many) => update({ cardinality: many ? "multiple" : undefined })} />
        Allow more than one item
      </label>
    </div>
  );
}

function savedLabel(collections: SiteSchema["collections"], id: string, key?: string): string | undefined {
  const collection = collections.find((entry) => entry.id === id);
  return key === undefined ? collection?.label : collection?.fields.find((field) => field.key === key)?.label;
}

const count = (total: number, noun: string) => `${total} ${noun}${total === 1 ? "" : "s"}`;
