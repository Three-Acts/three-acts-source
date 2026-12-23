import { useCallback, useEffect, useRef, useState } from "react";
import { useReportSaving } from "../../workspace/navigation";
import type { SiteConfig, SiteConfigPatch } from "../../cms/site-config";
import { KEPT_COPY, useActionToasts } from "../dashboard/action-toasts";
import { useSaveShortcut } from "../editor/use-save-shortcut";
import { configFieldErrors, isConfigChanged, type ConfigErrors } from "./site-config-text";

export type ConfigChanges = Omit<SiteConfigPatch, "expectedVersion">;
export type ConfigPageProps = {
  config: SiteConfig;
  onDirtyChange: (dirty: boolean) => void;
  /** Loads the latest settings and starts the page again from them. */
  onReload: () => void;
  save: (changes: ConfigChanges) => Promise<SiteConfig>;
};

type Options<Draft> = Omit<ConfigPageProps, "config"> & {
  changes: (draft: Draft) => ConfigChanges;
  /** The API's names for fields on this page, whose refusals show under them. */
  fields: readonly string[];
  /** "shop settings": what the toasts say was saved. */
  name: string;
  same: (left: Draft, right: Draft) => boolean;
  saved: Draft;
  /** What the page shows after a save. */
  shown: (config: SiteConfig, submitted: Draft) => Draft;
  validate: (draft: Draft) => ConfigErrors;
};

/** One page of site settings with its own Save. Problems show under their field, and everything else is a toast. */
export function useConfigForm<Draft>({ changes, fields, name, onDirtyChange, onReload, same, save, saved, shown, validate }: Options<Draft>) {
  const { failed, settled, toast } = useActionToasts();
  const [draft, setDraft] = useState(saved);
  const [errors, setErrors] = useState<ConfigErrors>({});
  const [saving, setSaving] = useState(false);
  useReportSaving(saving);
  const inFlight = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const dirty = !same(draft, saved);
  const failedTitle = `Couldn’t save the ${name}`;

  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  function showErrors(found: ConfigErrors) {
    setErrors(found);
    // After the errors render, take the person to the first one.
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("input[data-invalid], button[data-invalid]")?.focus());
  }

  async function submit() {
    if (!dirty || inFlight.current) return;
    const found = validate(draft);
    if (Object.keys(found).length) return showErrors(found);
    inFlight.current = true;
    setErrors({});
    setSaving(true);
    try {
      const config = await save(changes(draft));
      settled(failedTitle);
      // Anything typed meanwhile stays, as an unsaved change.
      setDraft((current) => current === draft ? shown(config, draft) : current);
      toast.push({ tone: "success", title: `${name[0].toUpperCase()}${name.slice(1)} saved`, duration: 5000 });
    } catch (error) {
      const refused = configFieldErrors(error, fields);
      if (refused) return showErrors(refused);
      if (!isConfigChanged(error)) return failed(failedTitle, error, () => latestSubmit.current(), KEPT_COPY);
      const id = toast.push({
        tone: "error", emphasis: "tinted", title: "Not saved — changed elsewhere",
        description: "Someone else saved these settings since you opened them. Reload to get the latest, then make your changes again.",
        actions: [{ label: "Reload latest", onClick: () => { toast.dismiss(id); onReload(); } }]
      });
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  // ⌘S and Try again send what the page holds when they're used.
  const latestSubmit = useRef(submit);
  useEffect(() => { latestSubmit.current = submit; });
  useSaveShortcut(useCallback(() => void latestSubmit.current(), []));

  /** `field` is the changed field's name in `errors`. */
  function edit(patch: Partial<Draft>, field: string) {
    setDraft((current) => ({ ...current, ...patch }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  return { dirty, draft, edit, errors, formRef, saving, setDraft, submit: () => void submit() };
}
