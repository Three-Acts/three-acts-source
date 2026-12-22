import { useId, type HTMLAttributes, type ReactNode } from "react";
import { Menu } from "@base-ui/react/menu";
import { CaretDownIcon, CheckIcon, TrashIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import type { FieldDraft } from "../../lib/field-drafts";
import { MAX_LABEL } from "../../lib/field-keys";
import { isMac } from "../../lib/platform";
import { focusRing, MenuItem, menuItemClass, MenuPopup, MenuSeparator } from "../atoms";
import { Toggle } from "../atoms/editor";
import { TypeIcon } from "../editor/field-type-icon";
import { FieldChoices } from "./field-choices";
import { FieldProblem } from "./field-problem";
import type { FieldTypeOption } from "./field-types";

type FieldRowProps = Omit<HTMLAttributes<HTMLElement>, "children"> & {
  allowsType: (type: string) => boolean;
  asksToDelete: boolean;
  describable?: boolean;
  disabled?: boolean;
  extra?: ReactNode;
  field: FieldDraft;
  keepsChoices?: boolean;
  /** Follows the pointer above the other rows. */
  lifted: boolean;
  /** The field's name, or its place while it has none. */
  name: string;
  noun: string;
  onDelete: () => void;
  problems: Record<string, string>;
  types: FieldTypeOption[];
  update: (change: Partial<FieldDraft>) => void;
};

const inlineInput = "w-full min-w-0 truncate rounded-cms-sm bg-transparent text-ui outline-none placeholder:text-cms-subtle disabled:cursor-not-allowed";

/** One field or question (Figma FieldBuilder / Row). */
export function FieldRow({ allowsType, asksToDelete, className, describable, disabled, extra, field, keepsChoices, lifted, name, noun, onDelete, problems, types, update, ...props }: FieldRowProps) {
  const id = useId();
  const type = types.find(({ value }) => value === field.type) ?? types[0];
  const nameProblem = problems[field.uid];
  const helpProblem = problems[`${field.uid}.helpText`];
  const requiredProblem = problems[`${field.uid}.required`];

  function changeType(value: string) {
    if (value === field.type) return;
    // What one type needs means nothing to another.
    update({ type: value, options: value === "select" ? [{ label: "", value: "" }] : undefined, collectionId: undefined, cardinality: undefined });
  }

  return (
    <div
      aria-label={name}
      className={cn(className, lifted ? "rounded-cms-sm bg-cms-elevated shadow-cms-popup ring-1 ring-cms-accent" : "bg-cms-surface transition-colors first:rounded-t-cms last:rounded-b-cms hover:bg-cms-raised")}
      data-field={field.uid}
      role="group"
      {...props}
    >
      <div className="flex items-center gap-0.5 p-2">
        <Menu.Root>
          <Menu.Trigger
            aria-describedby={`${id}-move`}
            aria-label={`${name}: ${type.label}. Change type or delete`}
            className={cn("flex h-6 w-9 shrink-0 items-center justify-center gap-0.5 rounded-cms-sm border border-cms-line bg-cms-raised text-cms-muted transition-colors hover:text-cms-text aria-expanded:border-cms-accent disabled:cursor-not-allowed", focusRing)}
            disabled={disabled}
          >
            <TypeIcon name={type.icon} />
            <CaretDownIcon aria-hidden="true" className="text-cms-text" size={10} weight="bold" />
          </Menu.Trigger>
          <MenuPopup align="start" className="w-52">
            <Menu.RadioGroup onValueChange={changeType} value={field.type}>
              {types.map(({ icon, label, value }) => (
                <Menu.RadioItem className={menuItemClass} closeOnClick disabled={!allowsType(value)} key={value} value={value}>
                  <span className="text-cms-muted"><TypeIcon name={icon} /></span>
                  <span className="flex-1">{label}</span>
                  <Menu.RadioItemIndicator className="text-cms-accent"><CheckIcon aria-hidden="true" size={13} /></Menu.RadioItemIndicator>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
            <MenuSeparator />
            <MenuItem danger icon={<TrashIcon size={14} />} onClick={onDelete}>Delete {noun}{asksToDelete ? "…" : ""}</MenuItem>
          </MenuPopup>
        </Menu.Root>
        <span className="sr-only" id={`${id}-move`}>Press {isMac ? "Option" : "Alt"} with the up or down arrow to move this {noun}.</span>
        <div className="min-w-0 flex-1">
          <input
            aria-describedby={nameProblem ? `${id}-name` : undefined}
            aria-invalid={nameProblem ? true : undefined}
            aria-label={`Name of ${name}`}
            autoComplete="off"
            className={cn(inlineInput, "block h-5.5 border border-transparent px-1.25 font-medium text-cms-text focus:border-cms-accent focus:bg-cms-bg aria-invalid:border-cms-danger")}
            disabled={disabled}
            maxLength={MAX_LABEL}
            onChange={(event) => update({ label: event.target.value })}
            onKeyDown={blurOnEnter}
            placeholder={noun === "question" ? "Question" : "Field name"}
            value={field.label}
          />
          {nameProblem ? <FieldProblem className="px-1.5" id={`${id}-name`}>{nameProblem}</FieldProblem> : null}
          {describable ? (
            <input
              aria-describedby={helpProblem ? `${id}-help` : undefined}
              aria-invalid={helpProblem ? true : undefined}
              aria-label={`Description of ${name}`}
              autoComplete="off"
              className={cn(inlineInput, "block h-4 px-1.5 text-cms-muted focus:bg-cms-bg focus:ring-1 focus:ring-cms-accent aria-invalid:ring-1 aria-invalid:ring-cms-danger")}
              disabled={disabled}
              onChange={(event) => update({ helpText: event.target.value })}
              onKeyDown={blurOnEnter}
              placeholder="Add a description"
              value={field.helpText ?? ""}
            />
          ) : null}
          {helpProblem ? <FieldProblem className="px-1.5" id={`${id}-help`}>{helpProblem}</FieldProblem> : null}
        </div>
        <div className="shrink-0 pl-2">
          <Toggle ariaLabel={`${name} is required`} checked={field.required === true} disabled={disabled} label="Required" labelFirst onChange={(required) => update({ required: required || undefined })} />
        </div>
      </div>
      {requiredProblem ? <FieldProblem className="pb-2 pl-13 pr-2">{requiredProblem}</FieldProblem> : null}
      {field.type === "select" ? (
        <FieldChoices
          disabled={disabled}
          keepsSaved={keepsChoices}
          name={name}
          onChange={(options) => update({ options })}
          options={field.options ?? []}
          problems={problems}
          uid={field.uid}
        />
      ) : null}
      {extra ? <div className="pb-2 pl-10.5 pr-2" data-row-extra="">{extra}</div> : null}
    </div>
  );
}

/** Enter finishes a name instead of saving the whole screen. */
function blurOnEnter(event: React.KeyboardEvent<HTMLInputElement>) {
  if (event.key !== "Enter") return;
  event.preventDefault();
  event.currentTarget.blur();
}
