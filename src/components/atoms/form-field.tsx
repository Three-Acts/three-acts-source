import type { ReactNode } from "react";
import { Field } from "@base-ui/react/field";
import { cn } from "../../lib/class-names";

export type FormFieldProps = {
  children: ReactNode;
  className?: string;
  /** Help text, wired to the control with `aria-describedby`. */
  description?: string;
  /** Help that reads after the control, such as what the chosen option means. Above it otherwise. */
  descriptionBelow?: boolean;
  /** Label and description on the left, a small control (a switch) on the right of the same row. */
  inline?: boolean;
  /** Only needed for controls Base UI cannot discover itself (e.g. a raw file input). */
  htmlFor?: string;
  /** Explicit associations for controls outside Base UI, such as CodeMirror. */
  labelId?: string;
  descriptionId?: string;
  /** Usually plain text; a node allows visually hidden context such as "(required to publish)". */
  label: ReactNode;
  /** Marks the label; set `required` on the control too so validation can fire. */
  required?: boolean;
  /**
   * An error from outside the control (e.g. the API refused to queue the record
   * because this field is empty). Marks the field invalid and is always shown.
   */
  error?: string;
  /** Names the error message, for a control Base UI can't describe by itself. */
  errorId?: string;
  /**
   * The app's own wording for native constraint failures, keyed by validity
   * state (`valueMissing`, `typeMismatch`, …), in place of the browser's
   * generic message. Shown by Base UI's Field validation, inside a Base UI
   * `Form` or on blur, never as the native bubble.
   */
  messages?: Partial<Record<ValidityKey, string>>;
};

export type ValidityKey = "valueMissing" | "typeMismatch" | "patternMismatch" | "tooShort" | "tooLong";

/**
 * Base UI Field wrapper for one labelled editor control. Base UI Input, Select,
 * Switch, and NumberField parts associate themselves with the label and the
 * description automatically, so no id threading is needed for those.
 */
export function FormField({ children, className, description, descriptionBelow, descriptionId, error, errorId, htmlFor, inline, label, labelId, messages, required }: FormFieldProps) {
  const labelNode = (
    <Field.Label className="flex items-center gap-1 text-ui font-medium text-cms-muted" htmlFor={htmlFor} id={labelId}>
      {label}
      {/* The accent is reserved for actions, so "you must fill this in" borrows the danger hue. */}
      {required ? (
        <span aria-hidden="true" className="text-cms-danger">
          *
        </span>
      ) : null}
    </Field.Label>
  );
  const descriptionNode = description ? <Field.Description className="m-0 text-ui text-cms-subtle" id={descriptionId}>{description}</Field.Description> : null;
  return (
    <Field.Root
      className={cn(
        "mb-4 grid gap-1 last:mb-0",
        inline && "grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3",
        // Composite controls aren't Base UI controls, so the invalid border
        // reaches their frames from here: the tag input and code editor
        // (`controlFrameClass`) and the rich-text editor's `.cms-rich-text`.
        "data-invalid:[&_.cms-control-frame]:border-cms-danger data-invalid:[&_.cms-rich-text]:border-cms-danger",
        // With the same resting 3px ring as an invalid input.
        "data-invalid:[&_:is(.cms-control-frame,.cms-rich-text)]:outline-3 data-invalid:[&_:is(.cms-control-frame,.cms-rich-text)]:outline-solid data-invalid:[&_:is(.cms-control-frame,.cms-rich-text)]:outline-offset-0 data-invalid:[&_:is(.cms-control-frame,.cms-rich-text)]:outline-cms-danger/25",
        className
      )}
      invalid={error ? true : undefined}
      validationMode="onBlur"
    >
      {inline ? (
        <div className="grid min-w-0 gap-0.5">
          {labelNode}
          {descriptionNode}
        </div>
      ) : (
        <>
          {labelNode}
          {descriptionBelow ? null : descriptionNode}
        </>
      )}
      {children}
      {!inline && descriptionBelow ? descriptionNode : null}
      {error ? (
        <Field.Error className="m-0 text-ui text-cms-danger" data-field-error="" id={errorId} match>
          {error}
        </Field.Error>
      ) : messages ? (
        (Object.entries(messages) as Array<[ValidityKey, string]>).map(([key, message]) => (
          <Field.Error className="m-0 text-ui text-cms-danger" key={key} match={key}>
            {message}
          </Field.Error>
        ))
      ) : (
        <Field.Error className="m-0 text-ui text-cms-danger" />
      )}
    </Field.Root>
  );
}
