import { collectionRegistry } from "./registry";
import { toCollection, type SiteSchema } from "./site-schema";
import { OTHER_FORMS_ID, type SiteFormSettings } from "./site-forms";
import type { CmsCollection } from "./types";

/**
 * The mock's collections and forms. Every mock site shares one dataset, so
 * they share these too. They last as long as the tab, since the dashboard
 * and the editor are separate page loads.
 */
/** `recipients` stays unset until someone saves addresses, as in the API. */
type StoredForms = Pick<SiteFormSettings, "version" | "definitions"> & { recipients?: SiteFormSettings["recipients"] };
type Stored = { schema: SiteSchema; forms: StoredForms };

const STORAGE_KEY = "three-acts:mock-site-content";
const empty = (): Stored => ({
  schema: { version: 0, collections: [] },
  forms: { version: 0, definitions: [] }
});

function storage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}

function load(): Stored {
  try {
    const stored = JSON.parse(storage()?.getItem(STORAGE_KEY) ?? "null") as Stored | null;
    if (Array.isArray(stored?.schema?.collections) && Array.isArray(stored.forms?.definitions)) return stored;
  } catch {
    // Unreadable: start empty, like a new site.
  }
  return empty();
}

let state = load();

export const mockSiteContent = (): Stored => structuredClone(state);

export function saveMockSiteContent(change: Partial<Stored>): void {
  state = structuredClone({ ...state, ...change });
  try {
    storage()?.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage full or blocked: the change still lasts until the next reload.
  }
}

export function resetMockSiteContent(): void {
  saveMockSiteContent(empty());
}

/** The registry the API would serve: the built-in collections, this site's own, and its forms by name. */
export function mockRegistry(): CmsCollection[] {
  const forms = [...state.forms.definitions.map(({ id, label }) => ({ label, value: id })), { label: "Other forms", value: OTHER_FORMS_ID }];
  return [
    ...collectionRegistry.map((collection): CmsCollection => collection.id !== "form-submissions" ? collection : {
      ...collection,
      fields: collection.fields.flatMap((field) => {
        if (field.key === "email") return [{ ...field, required: false }];
        if (field.key !== "form" || field.type !== "select") return [field];
        return [{ ...field, options: [...field.options, ...forms] }, { key: "originalForm", label: "Original form ID", type: "readonly" as const }];
      })
    }),
    ...state.schema.collections.map(toCollection)
  ];
}
