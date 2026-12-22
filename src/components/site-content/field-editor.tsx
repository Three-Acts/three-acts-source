import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { DotsSixVerticalIcon, PlusIcon, TrashIcon, XIcon } from "@phosphor-icons/react";
import { MAX_CHOICES, type Choice } from "../../lib/field-keys";
import { newFieldDraft, type FieldDraft } from "../../lib/field-drafts";
import { BareIconButton, Button, Checkbox, FormField, Input, Select, type SelectOption } from "../atoms";
import { SortableList } from "../atoms/sortable-list";

type FieldEditorProps = {
  /** "field" in a collection, "question" in a form. */
  noun: string;
  fields: FieldDraft[];
  types: SelectOption[];
  /** The type a new row starts with. */
  defaultType: string;
  max: number;
  /** What's wrong with a row, by `uid`. */
  problems: Record<string, string>;
  disabled: boolean;
  /** Items may already hold a saved field's value, so its type and choices stay. */
  keepSaved?: boolean;
  canRequire: (field: FieldDraft) => boolean;
  onChange: (fields: FieldDraft[]) => void;
  onRemove: (field: FieldDraft) => void;
  /** Settings only some types have, such as which collection a field links to. */
  extra?: (field: FieldDraft, update: (change: Partial<FieldDraft>) => void) => ReactNode;
};

/** The fields of a collection or the questions of a form: name, type, and what each type needs. */
export function FieldEditor({ canRequire, defaultType, disabled, extra, fields, keepSaved, max, noun, onChange, onRemove, problems, types }: FieldEditorProps) {
  const root = useRef<HTMLDivElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const focus = useRef<string | null>(null);

  useEffect(() => {
    const target = focus.current;
    if (target === null) return;
    focus.current = null;
    if (target === "") add.current?.focus();
    else root.current?.querySelector<HTMLElement>(`[data-field="${target}"] input`)?.focus();
  }, [fields]);

  const update = (uid: string, change: Partial<FieldDraft>) => onChange(fields.map((field) => field.uid === uid ? { ...field, ...change } : field));

  function row(field: FieldDraft, index: number, handleProps: ButtonHTMLAttributes<HTMLButtonElement>) {
    const saved = Boolean(keepSaved && field.key);
    const name = field.label.trim() || `${noun} ${index + 1}`;
    const type = types.find(({ value }) => value === field.type);
    const requirable = canRequire(field);
    return (
      <div className="grid gap-2 rounded-cms border border-cms-line-strong bg-cms-surface p-2" data-field={field.uid}>
        <div className="flex items-start gap-1.5">
          <BareIconButton {...handleProps} aria-label={`Move ${name}`} className="mt-1.5 touch-none text-cms-muted" disabled={disabled || fields.length < 2}>
            <DotsSixVerticalIcon aria-hidden="true" size={13} />
          </BareIconButton>
          <FormField className="mb-0 min-w-0 flex-1" error={problems[field.uid]} label={<span className="sr-only">Name of {noun} {index + 1}</span>}>
            <Input
              className="h-control"
              disabled={disabled}
              onValueChange={(label) => update(field.uid, { label })}
              placeholder={noun === "question" ? "What do you want to ask?" : "Field name"}
              value={field.label}
            />
          </FormField>
          <div className="mt-1 w-44 shrink-0">
            {saved ? <p className="m-0 flex h-control items-center px-2 text-cms-muted">{type?.label ?? field.type}</p> : (
              <Select
                ariaLabel={`Type of ${name}`}
                disabled={disabled}
                onValueChange={(value) => update(field.uid, { type: value, options: undefined, collectionId: undefined, cardinality: undefined })}
                options={types}
                value={field.type}
              />
            )}
          </div>
          <BareIconButton aria-label={`Remove ${name}`} className="mt-1.5 text-cms-muted hover:text-cms-danger" disabled={disabled} onClick={() => {
            if (!field.key || !keepSaved) focus.current = "";
            onRemove(field);
          }}>
            <TrashIcon aria-hidden="true" size={13} />
          </BareIconButton>
        </div>
        {field.type === "select" || extra?.(field, () => {}) || requirable || field.required ? (
          <div className="grid gap-2 pl-8.5">
            {field.type === "select" ? (
              <ChoiceList disabled={disabled} keepSaved={saved} name={name} onChange={(options) => update(field.uid, { options })} options={field.options ?? []} />
            ) : null}
            {extra?.(field, (change) => update(field.uid, change))}
            {requirable ? (
              <label className="flex w-fit items-center gap-2 text-cms-muted">
                <Checkbox ariaLabel={`${name} is required`} checked={field.required === true} disabled={disabled} onChange={(required) => update(field.uid, { required: required || undefined })} />
                Required
              </label>
            ) : field.required ? <p className="m-0 text-cms-subtle">Required</p> : null}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="grid gap-2" ref={root}>
      <SortableList
        disabled={disabled}
        getKey={({ uid }) => uid}
        items={fields}
        onMove={(from, to) => {
          const next = [...fields];
          next.splice(to, 0, ...next.splice(from, 1));
          onChange(next);
        }}
        renderItem={row}
      />
      <div className="flex items-center gap-2">
        <Button
          disabled={disabled || fields.length >= max}
          onClick={() => {
            const field = newFieldDraft(defaultType);
            focus.current = field.uid;
            onChange([...fields, field]);
          }}
          ref={add}
        >
          <PlusIcon aria-hidden="true" size={13} /> Add {noun}
        </Button>
        {fields.length >= max ? <span className="text-cms-subtle">You’ve added the most {noun}s allowed ({max}).</span> : null}
      </div>
    </div>
  );
}

function ChoiceList({ disabled, keepSaved, name, onChange, options }: { disabled: boolean; keepSaved: boolean; name: string; onChange: (options: Choice[]) => void; options: Choice[] }) {
  const root = useRef<HTMLDivElement>(null);
  const focus = useRef<number | null>(null);
  useEffect(() => {
    const index = focus.current;
    if (index === null) return;
    focus.current = null;
    root.current?.querySelectorAll<HTMLElement>("input")[index]?.focus();
  }, [options]);

  function add() {
    focus.current = options.length;
    onChange([...options, { label: "", value: "" }]);
  }

  return (
    <div aria-label={`Choices for ${name}`} className="grid gap-1" ref={root} role="group">
      {options.map((option, index) => (
        <div className="flex items-center gap-1" key={option.value || index}>
          <Input
            aria-label={`Choice ${index + 1} for ${name}`}
            disabled={disabled}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              if (options.length < MAX_CHOICES) add();
            }}
            onValueChange={(label) => onChange(options.map((entry, at) => at === index ? { ...entry, label } : entry))}
            placeholder={`Choice ${index + 1}`}
            value={option.label}
          />
          {keepSaved && option.value ? null : (
            <BareIconButton aria-label={`Remove choice ${option.label || index + 1}`} className="text-cms-muted hover:text-cms-danger" disabled={disabled} onClick={() => {
              focus.current = Math.max(0, index - 1);
              onChange(options.filter((_, at) => at !== index));
            }}>
              <XIcon aria-hidden="true" size={13} />
            </BareIconButton>
          )}
        </div>
      ))}
      <Button className="w-fit" disabled={disabled || options.length >= MAX_CHOICES} onClick={add} variant="ghost">
        <PlusIcon aria-hidden="true" size={13} /> Add choice
      </Button>
      {keepSaved && options.some(({ value }) => value) ? <p className="m-0 text-cms-subtle">Saved choices can be renamed but not removed, because items may use them.</p> : null}
    </div>
  );
}
