import { EMAIL_KEY, type SiteConfig } from "../../cms/site-config";

export const CONFIG_SECTIONS = ["shop", "payments", "email"] as const;
export type ConfigSection = (typeof CONFIG_SECTIONS)[number];

/** What a section shows, to tell whether someone else changed it. */
function shown({ email, payments, secrets = {}, shop, source }: SiteConfig, section: ConfigSection): string {
  const keys = (values: Record<string, unknown> = {}) => Object.entries(values).filter(([name]) => (name === EMAIL_KEY) === (section === "email")).sort();
  return JSON.stringify(section === "shop" ? [shop, source.shop]
    : [section === "email" ? email : payments, source[section], keys(source.credentials), keys(secrets)]);
}

/**
 * The version each section saves against. The API has one version for all the
 * settings, so after loading newer ones, unsaved edits in a section move to the
 * new version only if nobody else changed that section. Otherwise saving them
 * still asks for a reload instead of overwriting the other person's change.
 */
export function configVersions() {
  let current: SiteConfig | undefined;
  const started: Partial<Record<ConfigSection, number>> = {};
  return {
    /** Unsaved edits belong to the settings they started from. */
    editing(section: ConfigSection, dirty: boolean) {
      if (!dirty) delete started[section];
      else if (current) started[section] ??= current.version;
    },
    expected: (section: ConfigSection) => started[section] ?? current?.version ?? 0,
    /** Sections beside the one reloading that have no unsaved edits. What they still hold came from older settings. */
    unedited: (reloading: ConfigSection) => CONFIG_SECTIONS.filter((section) => section !== reloading && started[section] === undefined),
    /** Newer settings arrived, either loaded or as the answer to a section's own save. */
    received(next: SiteConfig, savedBy?: ConfigSection) {
      for (const section of CONFIG_SECTIONS) {
        if (current && started[section] === current.version && (section === savedBy || shown(current, section) === shown(next, section))) {
          started[section] = next.version;
        }
      }
      current = next;
    }
  };
}
