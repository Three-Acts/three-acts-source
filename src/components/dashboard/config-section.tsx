import type { FormEvent, ReactNode } from "react";
import { InfoIcon } from "@phosphor-icons/react";
import { Button } from "../atoms";
import { EditorSection } from "../editor/editor-section";
import { settingsSectionClass } from "./settings-skeleton";

export function ConfigForm({ children, label, onSubmit, title }: { children: ReactNode; label: string; onSubmit: () => void; title: string }) {
  return (
    <EditorSection className={settingsSectionClass} title={title}>
      <form aria-label={label} className="flex flex-col gap-4 outline-none" noValidate tabIndex={-1} onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = event.currentTarget;
        onSubmit();
        // After the errors render, take the person to the first one.
        requestAnimationFrame(() => form.querySelector<HTMLElement>("input[aria-invalid=true], input[data-invalid], button[data-invalid]")?.focus());
      }}>
        {children}
      </form>
    </EditorSection>
  );
}

/** The button goes away with the changes, so focus moves to its form instead of the top of the page. */
export function CancelChanges({ disabled, onCancel }: { disabled?: boolean; onCancel: () => void }) {
  return (
    <Button disabled={disabled} onClick={(event) => {
      event.currentTarget.form?.focus({ preventScroll: true });
      onCancel();
    }} variant="ghost">Cancel changes</Button>
  );
}

/** Says something the person should know before editing, such as where a setting comes from. */
export function ConfigNote({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 flex w-140 max-w-full items-start gap-2 text-ui text-cms-muted">
      <InfoIcon aria-hidden="true" className="mt-0.5 shrink-0 text-cms-subtle" size={13} />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

export function SaveFailure({ busy, failure, onReload }: { busy: boolean; failure?: { message: string; changed?: boolean }; onReload: () => void }) {
  return (
    <div className="empty:hidden" role="alert">
      {failure ? (
        <div className="flex w-140 max-w-full flex-wrap items-center gap-3 text-ui text-cms-danger">
          <span className="min-w-0 flex-1 basis-60">{failure.message}</span>
          {failure.changed ? (
            <Button disabled={busy} onClick={(event) => {
              // As with Cancel changes, the button goes away with the message.
              event.currentTarget.form?.focus({ preventScroll: true });
              onReload();
            }}>Reload settings</Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
