import { useRef, useState, type MouseEvent } from "react";
import { Popover } from "@base-ui/react/popover";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react";
import type { CmsField } from "../../cms/types";
import { cn } from "../../lib/class-names";
import { isMac } from "../../lib/platform";
import { focusRing, insetFocusRing, PopoverPopup } from "../atoms";
import { fieldFocusTarget } from "./field-focus";
import { FieldTypeIcon } from "./field-type-icon";

type FieldLabelProps = {
  field: CmsField;
  /** Puts the field back to its live value. Given only while the two differ: it is what turns the label blue. */
  onReset?: () => void;
};

/**
 * A CMS item's field label: the type icon, then the name. Goes in the `label`
 * of a `FieldControl`, inside its real `<label>` or `<legend>`, so the text
 * must stay exactly the field's name: controls take their name from it.
 */
export function FieldLabel({ field, onReset }: FieldLabelProps) {
  if (onReset) return <ChangedFieldLabel field={field} onReset={onReset} />;
  return <><FieldTypeIcon field={field} />{field.label}</>;
}

/**
 * The label of a field that differs from the live site (Figma FormField
 * Changed=Yes): light blue on an accent tint. It opens the one-action reset
 * popover; Option + click resets straight away. A button inside a label
 * neither focuses nor toggles that label's control.
 */
function ChangedFieldLabel({ field, onReset }: Required<FieldLabelProps>) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  function resetFromPopover(event: MouseEvent) {
    // The label and this popover go once the field matches, and focus with
    // them. From the keyboard (a click with no pointer) it moves on to the control.
    const fieldRoot = event.detail === 0 ? triggerRef.current?.closest<HTMLElement>("label, legend")?.parentElement : null;
    onReset();
    if (fieldRoot) requestAnimationFrame(() => fieldFocusTarget(fieldRoot)?.focus());
  }

  return (
    <Popover.Root
      onOpenChange={(next, { event, reason }) => {
        if (reason === "trigger-press" && "altKey" in event && event.altKey) onReset();
        else setOpen(next);
      }}
      open={open}
    >
      <Popover.Trigger
        aria-description="Changed. Open to reset it to the live value."
        // Also the text its label gives the control. Unnamed, the button would take its name from the label it sits in: nothing.
        aria-label={field.label}
        className={cn(
          "relative isolate flex min-w-0 cursor-pointer items-center gap-1 rounded-cms-sm text-left text-cms-light",
          // The tint reaches past the text without moving anything around it.
          "before:absolute before:-inset-x-0.5 before:-inset-y-px before:-z-1 before:rounded-cms-sm before:bg-cms-accent/15 before:transition-colors",
          "hover:before:bg-cms-accent/30 focus-visible:before:bg-cms-accent/30 aria-expanded:before:bg-cms-accent/30",
          focusRing
        )}
        data-field-reset=""
        ref={triggerRef}
      >
        <FieldTypeIcon field={field} />
        {field.label}
      </Popover.Trigger>
      <PopoverPopup align="start" aria-label={`${field.label} changed`} className="w-max rounded-cms!">
        <button
          className={cn("flex items-center justify-between gap-4 border-b border-cms-line-strong px-2 py-1.5 text-left transition-colors hover:bg-cms-raised focus-visible:bg-cms-raised", insetFocusRing)}
          onClick={resetFromPopover}
          type="button"
        >
          <span className="flex items-center gap-1.5">
            <ArrowCounterClockwiseIcon aria-hidden="true" className="shrink-0 text-cms-muted" size={14} />
            Reset
          </span>
          <span aria-hidden="true" className="text-cms-muted">{isMac ? "Option" : "Alt"} + click</span>
        </button>
        <Popover.Description className="m-0 px-2 py-1.5 text-cms-muted">Resetting will revert to the live value.</Popover.Description>
      </PopoverPopup>
    </Popover.Root>
  );
}
