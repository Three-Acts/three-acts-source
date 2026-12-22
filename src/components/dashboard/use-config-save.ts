import { useEffect, useRef, useState } from "react";
import type { SiteConfig, SiteConfigPatch } from "../../cms/site-config";
import { refusalMessage } from "./action-toasts";
import { configFailure, type ConfigErrors } from "./site-config-text";

export type ConfigChanges = Omit<SiteConfigPatch, "expectedVersion">;
export type SaveConfig = (changes: ConfigChanges) => Promise<SiteConfig>;
export type ConfigSectionProps = {
  config: SiteConfig;
  save: SaveConfig;
  /** Reports unsaved changes, so leaving the page asks first. */
  onDirty: (dirty: boolean) => void;
  /** Loads the latest settings after someone else changed them. Rejects when they can’t load. */
  onReload: () => Promise<void>;
  onSaved: (title: string, description?: string) => void;
};

/** Width of every field on the site configuration page. */
export const configField = "mb-0 w-140 max-w-full";

/** Saving one section: its own errors, so a problem in one never blocks another. */
export function useConfigSave({ onDirty, onReload, save }: Pick<ConfigSectionProps, "onDirty" | "onReload" | "save">, dirty: boolean, fields: readonly string[]) {
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<ConfigErrors>({});
  const [failure, setFailure] = useState<{ message: string; changed?: boolean }>();
  const saving = useRef(false);

  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);

  /** Resolves with what was saved, or nothing when it failed and the reason is shown. */
  async function run(changes: ConfigChanges): Promise<SiteConfig | undefined> {
    if (saving.current) return undefined;
    saving.current = true;
    setBusy(true);
    setFailure(undefined);
    setErrors({});
    try {
      return await save(changes);
    } catch (error) {
      const found = configFailure(error, fields);
      setErrors(found.fields);
      setFailure(found.message ? { message: found.message, changed: found.changed } : undefined);
      return undefined;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  /** Swaps this section’s edits for the latest settings. When those can’t load, the edits stay and it can be tried again. */
  async function reload(reset: () => void) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      await onReload();
      reset();
      setErrors({});
      setFailure(undefined);
    } catch (error) {
      setFailure({ message: refusalMessage(error) ?? "The latest settings couldn’t load. Check your connection and try again.", changed: true });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function clear(...names: string[]) {
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([name]) => !names.includes(name))));
    setFailure((current) => current?.changed ? current : undefined);
  }

  return { busy, errors, failure, setErrors, run, reload, clear };
}
