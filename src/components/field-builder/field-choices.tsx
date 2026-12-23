import { useEffect, useId, useRef } from "react";
import { DotsSixVerticalIcon, PlusIcon, XIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import { MAX_CHOICES, MAX_LABEL, type Choice } from "../../lib/field-keys";
import { BareIconButton, Button, focusRing, Input } from "../atoms";
import { SortableList } from "../atoms/sortable-list";
import { FieldProblem } from "./field-problem";

type FieldChoicesProps = {
  disabled?: boolean;
  keepsSaved?: boolean;
  name: string;
  onChange: (options: Choice[]) => void;
  options: Choice[];
  problems: Record<string, string>;
  uid: string;
};

/** The choices under a "Choice from a list" row (Figma FieldBuilder / Choice). */
export function FieldChoices({ disabled, keepsSaved, name, onChange, options, problems, uid }: FieldChoicesProps) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const focus = useRef<number | null>(null);
  useEffect(() => {
    const index = focus.current;
    if (index === null) return;
    focus.current = null;
    root.current?.querySelectorAll<HTMLElement>("input")[index]?.focus();
  }, [options]);

  function add(at = options.length) {
    if (options.length >= MAX_CHOICES) return;
    focus.current = at;
    onChange([...options.slice(0, at), { label: "", value: "" }, ...options.slice(at)]);
  }

  return (
    <div aria-label={`Choices for ${name}`} className="grid gap-1 pb-2 pl-10.5 pr-2" data-row-extra="" ref={root} role="group">
      <SortableList
        disabled={disabled}
        // A new choice has no value yet, so its place stands in for one.
        getKey={({ value }, index) => value || `new-${index}`}
        items={options}
        onMove={(from, to) => {
          const next = [...options];
          next.splice(to, 0, ...next.splice(from, 1));
          onChange(next);
        }}
        renderItem={({ label, value }, index, handleProps) => {
          const problem = problems[`${uid}.options.${index}`];
          return (
            <div className="py-1">
              <div className="flex items-center gap-1">
                <button {...handleProps} aria-label={`Move choice ${label || index + 1}`} className={cn("grid h-7 w-3.5 shrink-0 place-items-center rounded-cms-sm text-cms-muted", focusRing)} disabled={disabled || options.length < 2} type="button">
                  <DotsSixVerticalIcon aria-hidden="true" size={14} weight="bold" />
                </button>
                <Input
                  aria-describedby={problem ? `${id}-${index}` : undefined}
                  aria-label={`Choice ${index + 1} for ${name}`}
                  className="min-w-0 flex-1"
                  disabled={disabled}
                  invalid={Boolean(problem)}
                  maxLength={MAX_LABEL}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    add(index + 1);
                  }}
                  onValueChange={(next) => onChange(options.map((option, at) => at === index ? { ...option, label: next } : option))}
                  value={label}
                />
                {keepsSaved && value ? null : (
                  <BareIconButton aria-label={`Remove choice ${label || index + 1}`} disabled={disabled} onClick={() => {
                    focus.current = Math.max(0, index - 1);
                    onChange(options.filter((_, at) => at !== index));
                  }}>
                    <XIcon aria-hidden="true" size={14} />
                  </BareIconButton>
                )}
              </div>
              {problem ? <FieldProblem className="pl-4.5 pt-1" id={`${id}-${index}`}>{problem}</FieldProblem> : null}
            </div>
          );
        }}
      />
      {problems[`${uid}.options`] ? <FieldProblem className="pl-4.5">{problems[`${uid}.options`]}</FieldProblem> : null}
      <Button className="ml-0.5 w-fit" disabled={disabled || options.length >= MAX_CHOICES} onClick={() => add()} variant="ghost">
        <PlusIcon aria-hidden="true" size={13} /> Add choice
      </Button>
    </div>
  );
}
