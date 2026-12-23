import type { FormEvent, ReactNode, RefObject } from "react";
import { ScrollArea } from "../atoms";
import { RecordEditor } from "../editor";
import { SaveChangesButton, SaveStateLabel } from "../editor/save-controls";
import { SettingsHeader } from "../editor/settings-header";
import { SettingsShell } from "./settings-shell";

type ConfigFormProps = {
  children: ReactNode;
  form: { dirty: boolean; formRef: RefObject<HTMLFormElement | null>; saving: boolean; submit: () => void };
  /** Whether anything is saved yet. Until then the page shows the defaults, and there's no "Saved" to report. */
  stored: boolean;
  title: string;
};

export function ConfigForm({ children, form: { dirty, formRef, saving, submit }, stored, title }: ConfigFormProps) {
  const state = saving ? { kind: "saving", label: "Saving…" } as const
    : dirty ? { kind: "unsaved", label: "Unsaved changes" } as const
    : stored ? { kind: "saved", label: "Saved" } as const : null;
  return (
    <SettingsShell
      header={
        <SettingsHeader
          action={
            <>
              <RecordEditor.StatusLine>{state ? <SaveStateLabel {...state} /> : null}</RecordEditor.StatusLine>
              <SaveChangesButton disabled={!dirty || saving} onSave={submit} saving={saving} />
            </>
          }
          title={title}
        />
      }
      title={title}
    >
      <ScrollArea className="min-h-0 flex-1">
        <form aria-label={title} noValidate onSubmit={(event: FormEvent) => { event.preventDefault(); submit(); }} ref={formRef}>
          {children}
          {/* Enter in a field saves, though Save sits in the header. Also keeps the rule under the last section. */}
          <button className="hidden" type="submit" />
        </form>
      </ScrollArea>
    </SettingsShell>
  );
}
