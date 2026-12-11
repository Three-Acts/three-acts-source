import type { FormEvent, ReactNode } from "react";
import { Button, type ButtonVariant } from "../atoms";

/** The form inside the dialog. Its submit button is in the dialog's footer, tied to it by `form={formId}`. */
export function DialogForm({ busy, busyLabel, children, className = "flex flex-col gap-3", formId, onSubmit }: { busy: boolean; busyLabel: string; children: ReactNode; className?: string; formId: string; onSubmit: (event: FormEvent) => void }) {
  return (
    <form aria-busy={busy || undefined} className={className} id={formId} noValidate onSubmit={onSubmit}>
      {children}
      <span aria-live="polite" className="sr-only">{busy ? busyLabel : ""}</span>
    </form>
  );
}

/** Cancel and the submit button, tied to the form by `formId`. */
export function DialogFooter({ busy, busyLabel, canSubmit, formId, onCancel, submitLabel, submitVariant = "primary" }: { busy: boolean; busyLabel: string; canSubmit: boolean; formId: string; onCancel: () => void; submitLabel: string; submitVariant?: ButtonVariant }) {
  return (
    <>
      <Button disabled={busy} onClick={onCancel}>Cancel</Button>
      <Button disabled={busy || !canSubmit} form={formId} type="submit" variant={submitVariant}>{busy ? busyLabel : submitLabel}</Button>
    </>
  );
}
