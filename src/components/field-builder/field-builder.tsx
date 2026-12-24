import { useEffect, useRef, type ReactNode } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import { newFieldDraft, type FieldDraft } from "../../lib/field-drafts";
import { Button } from "../atoms";
import { useRowDrag } from "../atoms/use-row-drag";
import { FieldRow } from "./field-row";
import type { FieldTypeOption } from "./field-types";

type FieldBuilderProps = {
  /** "field" in a collection, "question" in a form. */
  noun: "field" | "question";
  fields: FieldDraft[];
  /** The first is what a new row starts with. */
  types: FieldTypeOption[];
  max?: number;
  /** What's wrong, by the row's `uid` and the part of it after that. */
  problems: Record<string, string>;
  disabled?: boolean;
  /** Each row also takes a one-line description. */
  describable?: boolean;
  /** Whether a row may become another type. Any may, unless something stored depends on it. */
  allowsType?: (field: FieldDraft, type: string) => boolean;
  /** Saved items may use a saved choice, so it can be renamed but not removed. */
  keepsChoices?: boolean;
  /** Deleting this row asks first. */
  asksToDelete?: (field: FieldDraft) => boolean;
  onChange: (fields: FieldDraft[]) => void;
  onDelete: (field: FieldDraft) => void;
  /** Settings only some types have, such as which collection a field links to. */
  extra?: (field: FieldDraft, update: (change: Partial<FieldDraft>) => void) => ReactNode;
};

/**
 * The fields of a collection or the questions of a form (Figma FieldBuilder).
 * Names and descriptions are edited in place, the button in front of a row
 * changes its type or deletes it, and dragging a row moves it.
 */
export function FieldBuilder({ allowsType = () => true, asksToDelete = () => false, describable, disabled, extra, fields, keepsChoices, max, noun, onChange, onDelete, problems, types }: FieldBuilderProps) {
  const add = useRef<HTMLButtonElement>(null);
  // The row to type in next, or "" for the button that adds one.
  const focus = useRef<string | null>(null);
  const nameOf = (index: number) => fields[index]?.label.trim() || `${noun} ${index + 1}`;
  const { announcement, gap, lifted, rootRef, rowProps } = useRowDrag({
    items: fields, disabled, rowLabel: nameOf,
    onMove: (from, to) => {
      const next = [...fields];
      next.splice(to, 0, ...next.splice(from, 1));
      onChange(next);
    }
  });

  useEffect(() => {
    const target = focus.current;
    if (target === null) return;
    focus.current = null;
    if (target === "") add.current?.focus();
    else rootRef.current?.querySelector<HTMLElement>(`[data-field="${target}"] input`)?.focus();
  }, [fields, rootRef]);

  const update = (uid: string, change: Partial<FieldDraft>) => onChange(fields.map((field) => field.uid === uid ? { ...field, ...change } : field));

  return (
    <div className="grid justify-items-start gap-2">
      <span aria-live="polite" className="sr-only" role="status">{announcement}</span>
      {fields.length ? (
        <div className={cn("w-full rounded-cms border border-cms-line", gap ? "bg-cms-bg" : "bg-cms-surface")}>
          <div className="relative divide-y divide-cms-line" ref={rootRef}>
            {fields.map((field, index) => (
              <FieldRow
                {...rowProps(index)}
                allowsType={(type) => allowsType(field, type)}
                asksToDelete={asksToDelete(field)}
                describable={describable}
                disabled={disabled}
                extra={extra?.(field, (change) => update(field.uid, change))}
                field={field}
                keepsChoices={keepsChoices}
                key={field.uid}
                lifted={lifted === index}
                name={nameOf(index)}
                noun={noun}
                onDelete={() => {
                  if (!asksToDelete(field)) focus.current = "";
                  onDelete(field);
                }}
                problems={problems}
                types={types}
                update={(change) => update(field.uid, change)}
              />
            ))}
            {gap ? <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-5 h-0.5 -translate-y-px bg-cms-accent" style={{ top: gap.top }} /> : null}
          </div>
        </div>
      ) : null}
      <Button
        disabled={disabled || (max !== undefined && fields.length >= max)}
        onClick={() => {
          const field = newFieldDraft(types[0].value);
          focus.current = field.uid;
          onChange([...fields, field]);
        }}
        ref={add}
      >
        <PlusIcon aria-hidden="true" size={13} /> Add {noun}
      </Button>
      {max !== undefined && fields.length >= max ? <p className="m-0 text-ui text-cms-subtle">You’ve added the most {noun}s allowed ({max}).</p> : null}
    </div>
  );
}
