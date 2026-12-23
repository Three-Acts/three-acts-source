import { useState, type ReactNode } from "react";
import { LinkSimpleIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import type { PrimitiveField, ReferenceField } from "../../cms/types";
import { Button, FormField, inputVariants, ReadOnlyHint, Select, type SelectOption } from "../atoms";
import { ReferenceStatus } from "./reference-status";
import { useReferenceChoices } from "./use-reference-choices";

type ReferenceControlProps = {
  field: (PrimitiveField & { reference: NonNullable<PrimitiveField["reference"]> }) | ReferenceField;
  /** The visible label; the field's name by default. */
  label?: ReactNode;
  readOnly?: boolean;
  onChange: (value: string) => void;
  value: string;
  /** A message for this field from outside (e.g. the API refused to queue the record): shown inline, trigger marked invalid. */
  error?: string;
};

/** A relationship picker backed by the injected CMS adapter, with string storage. */
export function ReferenceControl({ error, field, label = field.label, onChange, value, readOnly }: ReferenceControlProps) {
  const collectionId = field.type === "reference" ? field.collectionId : field.reference.collectionId;
  const valueField = field.type === "reference" ? undefined : field.reference.valueField;
  const { choices, collectionLabel, error: loadError, loading, retry } = useReferenceChoices(collectionId, valueField);
  const state = loading ? null : {
    error: loadError,
    collectionLabel,
    options: choices.map((choice) => choice.status ? {
      label: choice.label,
      value: choice.value,
      icon: <LinkSimpleIcon aria-hidden="true" className="shrink-0 text-cms-connection" size={13} />,
      trailing: <ReferenceStatus live={choice.live} status={choice.status} />
    } : { label: choice.label, value: choice.value })
  };

  const missing = Boolean(state && !state.error && value && !state.options.some((option) => option.value === value));
  const options: SelectOption[] = [
    // A link icon on the empty choice too: purple says this picks from another collection.
    { label: loading ? "Loading choices…" : field.required ? `Select ${field.label.toLowerCase()}…` : "None", placeholder: true, value: "", icon: <LinkSimpleIcon aria-hidden="true" className="shrink-0 text-cms-connection" size={13} /> },
    ...(state?.options ?? [])
  ];

  // Preserve legacy/deleted values through loading and failure as well. An
  // unknown choice must never silently become the blank option on save. Once
  // seen, an unknown value stays in the list: removing the selected item in
  // the same render that picks its replacement makes Base UI Select report
  // `null`, which would store an empty reference.
  const [retained, setRetained] = useState<string[]>([]);
  if (value && !options.some((option) => option.value === value) && !retained.includes(value)) {
    setRetained([...retained, value]);
  }
  // This render already includes the current value; the state update above lands next render.
  const unknownValues = value && !retained.includes(value) ? [...retained, value] : retained;
  for (const unknown of unknownValues) {
    if (!options.some((option) => option.value === unknown)) {
      options.push({ label: state && !state.error ? `${unknown} (unavailable)` : unknown, value: unknown });
    }
  }

  if (readOnly) {
    // ReferenceSelect State=Read-only: the linked record in purple, full
    // strength, with its status and a lock instead of the chevron.
    const selected = state?.options.find((option) => option.value === value);
    const selectedLabel = !value ? "None" : selected?.label ?? (state && !state.error ? `${value} (unavailable)` : value);
    return (
      <FormField description={field.helpText} error={error} label={label}>
        <div className={cn(inputVariants({ tone: "display" }), "min-h-control gap-1.5", value && "border-cms-connection-line bg-cms-connection-surface text-cms-text")}>
          {value ? <LinkSimpleIcon aria-hidden="true" className="shrink-0 text-cms-connection" size={13} /> : null}
          <span className="min-w-0 flex-1 truncate">{selectedLabel}</span>
          {selected && "trailing" in selected ? selected.trailing : null}
          <ReadOnlyHint />
        </div>
      </FormField>
    );
  }

  return (
    <FormField description={field.helpText} error={error} label={label} required={!readOnly && field.required}>
      <div>
        <Select
          className="border-cms-connection-line bg-cms-connection-surface focus-visible:ring-cms-connection"
          disabled={readOnly || loading || Boolean(state?.error)}
          onValueChange={onChange}
          options={options}
          popupHeader={(
            <div className="flex min-w-0 items-center gap-1.5 text-ui font-medium text-cms-connection">
              <LinkSimpleIcon aria-hidden="true" className="shrink-0" size={12} />
              <span className="truncate">{state?.collectionLabel ?? "Related collection"}</span>
              <span className="shrink-0 text-cms-connection/70">·</span>
              <span className="shrink-0 text-cms-connection/80">Reference target</span>
            </div>
          )}
          value={value}
        />
      </div>
      {loading ? <span className="text-ui text-cms-subtle" role="status">Loading related content…</span> : null}
      {state?.error ? (
        <div className="flex items-start justify-between gap-2">
          <p className="m-0 text-ui text-cms-danger" role="alert">Could not load choices. {state.error}</p>
          <Button onClick={retry}>Retry</Button>
        </div>
      ) : null}
      {state && !state.error && state.options.length === 0 ? (
        <p className="m-0 text-ui text-cms-subtle">No related records are available. Add one in the related collection first.</p>
      ) : null}
      {missing ? (
        <p className="m-0 text-ui text-cms-draft">This saved reference is unavailable. Its value has been kept; choose a replacement when ready.</p>
      ) : null}
    </FormField>
  );
}
