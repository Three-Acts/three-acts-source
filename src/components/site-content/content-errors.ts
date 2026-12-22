import { ApiRequestError } from "@three-acts/sdk";

export type ContentFailure = {
  message: string;
  /** Someone else saved first. Only loading their version can continue. */
  stale?: boolean;
  /** Trying again can't help: the person lost access, or the site doesn't have this. */
  final?: boolean;
};

const byCode: Record<string, ContentFailure> = {
  schema_changed: { stale: true, message: "Someone else changed the collections while you were editing. Load the latest version, then make your changes again." },
  forms_changed: { stale: true, message: "Someone else changed the form settings while you were editing. Load the latest version, then make your changes again." },
  schema_in_use: { message: "Some items still use this. Clear it in every item, or delete the items, then remove it. Published items count too." },
  schema_reference: { message: "Another collection has a field that links to this one. Remove that field first." },
  feature_disabled: { final: true, message: "This website has its own database, so this is set up in its code. Ask your developer to change it." },
  forms_not_installed: { final: true, message: "Form settings aren’t ready on this website yet. Ask your developer to finish setting it up." },
  schema_guard_required: { final: true, message: "Removing isn’t ready on this website yet. Ask your developer to finish setting it up. Nothing was removed." }
};

const codeOf = (error: unknown) => error && typeof error === "object" && "code" in error ? String(error.code) : undefined;

const statusOf = (error: unknown) => error && typeof error === "object" && "status" in error ? error.status : undefined;

/** Whether the site has no such thing: it keeps its content in a database of its own, or its API is older than this screen. */
export const notOnThisSite = (error: unknown) => statusOf(error) === 404 || ["feature_disabled", "not_found"].includes(codeOf(error) ?? "");

/** Why published versions couldn't be read. `missing` is for a site, or a version, that isn't there. */
export function historyFailure(error: unknown, missing: string, fallback: string): ContentFailure {
  if (notOnThisSite(error)) return { final: true, message: missing };
  if (codeOf(error) === "forbidden" || statusOf(error) === 403) return { final: true, message: "You no longer have access to published versions. Ask an agency administrator." };
  return { message: fallback };
}

/** Why an item couldn't be brought back from an earlier published version. */
export function restoreFailure(error: unknown): ContentFailure {
  switch (codeOf(error)) {
    case "schema_changed": return { message: "This collection’s fields have changed since then, so the item can’t be restored as it was. Add it again by hand." };
    case "conflict": return { stale: true, message: "Someone changed this item just now. Load the latest, then check it before restoring." };
    case "not_found": return { stale: true, message: "This item is no longer in that version. Load the latest and try again." };
    case "validation": return { message: error instanceof Error && error.message ? error.message : "This item can’t be saved as it was. Add it again by hand." };
    case "forbidden": return { final: true, message: "You no longer have access to restore items. Ask an agency administrator." };
    default: return { message: "The item couldn’t be restored. Check your connection and try again." };
  }
}

/** What went wrong, for someone who has never seen an API. */
export function contentFailure(error: unknown, fallback: string): ContentFailure {
  if (!(error instanceof ApiRequestError)) return { message: fallback };
  const known = byCode[error.code ?? ""];
  if (known) return known;
  if (error.status === 404) return { final: true, message: "This isn’t available on this website yet. Ask your developer if you need it." };
  if (error.status === 403) return { final: true, message: "You no longer have access to change this. Ask an agency administrator." };
  if (error.status === 422 && error.message) return { message: error.message };
  return { message: fallback };
}
