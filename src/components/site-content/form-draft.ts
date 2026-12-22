import type { MembersView } from "@three-acts/authoring/agency";
import { formTypes } from "@three-acts/sdk/forms";
import type { SelectOption } from "../atoms";
import { formNameFromId } from "../forms/submissions";
import {
  formProblems, newFormFieldKey, newFormId, normalizeAddress, OTHER_FORMS_ID,
  type FormRecipients, type SiteFormDefinition, type SiteFormField, type SiteFormFieldType, type SiteFormSettings
} from "../../cms/site-forms";
import { keyedChoices, keyedFields, type FieldDraft } from "../../lib/field-drafts";

/** Where a form's messages go: the site's usual addresses, its own, or nowhere. */
export type Routing = "default" | "own" | "none";
export type FormDraft = {
  id: string;
  label: string;
  fields: FieldDraft[];
  enabled: boolean;
  /** Its questions can be edited here. Built-in and undefined forms are the website's own. */
  defined: boolean;
  routing: Routing;
  addresses: string[];
};

export const questionTypes: SelectOption[] = [
  { value: "text", label: "Short answer" },
  { value: "textarea", label: "Long answer" },
  { value: "email", label: "Email address" },
  { value: "boolean", label: "Checkbox" },
  { value: "select", label: "Choice from a list" }
];

export type FormRow = { id: string; label: string; state: "on" | "off" | "built-in" | "undefined"; count: number };

const builtIn: Record<string, string> = { contact: "Contact", newsletter: "Newsletter", inquiry: "Inquiry" };
export const isBuiltIn = (id: string) => formTypes.some((type) => type === id);

/** Every form worth a row: defined, built in, or sent by the site without a definition. */
export function formRows({ definitions, seen }: SiteFormSettings): FormRow[] {
  const counts = new Map(seen.map(({ id, count }) => [id, count]));
  const defined = new Set(definitions.map(({ id }) => id));
  const rows: FormRow[] = definitions.map(({ id, label, enabled }) => ({ id, label, state: enabled === false ? "off" : "on", count: counts.get(id) ?? 0 }));
  for (const id of formTypes) rows.push({ id, label: builtIn[id] ?? id, state: "built-in", count: counts.get(id) ?? 0 });
  for (const { id, count } of seen) {
    if (id && !defined.has(id) && !isBuiltIn(id)) rows.push({ id, label: formNameFromId(id), state: "undefined", count });
  }
  return rows;
}

export const emptyForm = (): FormDraft => ({ id: "", label: "", fields: [], enabled: true, defined: true, routing: "default", addresses: [] });

export function formDraft(row: FormRow, { definitions, recipients }: SiteFormSettings): FormDraft {
  const definition = definitions.find(({ id }) => id === row.id);
  const own = recipients.forms[row.id];
  return {
    id: row.id, label: row.label, defined: Boolean(definition), enabled: definition?.enabled !== false,
    fields: (definition?.fields ?? []).map((field) => ({ ...field, uid: field.key })),
    routing: own === undefined ? "default" : own.length ? "own" : "none",
    addresses: own ?? []
  };
}

/** "Other forms" gathers several forms, so it can't have addresses of its own. */
export const canRoute = (id: string) => id !== OTHER_FORMS_ID;

const toQuestion = ({ key, label, type, required, options }: FieldDraft): SiteFormField => ({
  key, label: label.trim(), type: type as SiteFormFieldType,
  ...(required ? { required } : {}),
  ...(type === "select" ? { options: keyedChoices(options) } : {})
});

const routesWithout = (id: string, { recipients }: SiteFormSettings): FormRecipients["forms"] =>
  Object.fromEntries(Object.entries(recipients.forms).filter(([form]) => form !== id));

const sameAddresses = (a?: string[], b?: string[]) => JSON.stringify(a) === JSON.stringify(b);

/** What to save for one form, and what's wrong with it: `label`, `addresses`, or a question's row. */
export function applyForm(draft: FormDraft, settings: SiteFormSettings): { id: string; definitions?: SiteFormDefinition[]; recipients?: FormRecipients; problems: Record<string, string> } {
  const taken = [...settings.definitions, ...settings.seen].map(({ id }) => id);
  const id = draft.id || newFormId(draft.label, taken);
  const problems: Record<string, string> = {};
  let definitions: SiteFormDefinition[] | undefined;
  if (draft.defined) {
    const definition: SiteFormDefinition = {
      id, label: draft.label.trim(), fields: keyedFields(draft.fields.map(toQuestion), newFormFieldKey),
      ...(draft.enabled ? {} : { enabled: false })
    };
    definitions = draft.id ? settings.definitions.map((form) => form.id === id ? definition : form) : [...settings.definitions, definition];
    const found = formProblems(definition, settings.definitions);
    if (found.label) problems.label = found.label;
    definition.fields.forEach(({ key }, index) => {
      if (found[key]) problems[draft.fields[index].uid] = found[key];
    });
  }
  if (draft.routing === "own" && !draft.addresses.length) problems.addresses = "Add an address, or choose not to send emails.";
  const route = draft.routing === "default" ? undefined : draft.routing === "own" ? draft.addresses : [];
  const { default: usual, forms } = settings.recipients;
  // Sending addresses stores them, which replaces any the developer set up elsewhere. So only a real change is sent.
  const recipients = sameAddresses(route, forms[id]) ? undefined : { default: usual, forms: { ...routesWithout(id, settings), ...(route ? { [id]: route } : {}) } };
  return { id, definitions, ...(recipients ? { recipients } : {}), problems };
}

/** What to save for the usual addresses, or undefined when they're the same. */
export function applyAddresses(addresses: string[], { recipients }: SiteFormSettings): { recipients: FormRecipients } | undefined {
  return sameAddresses(addresses, recipients.default) ? undefined : { recipients: { ...recipients, default: addresses } };
}

export function withoutForm(id: string, settings: SiteFormSettings): { definitions: SiteFormDefinition[]; recipients?: FormRecipients } {
  return {
    definitions: settings.definitions.filter((form) => form.id !== id),
    ...(Object.hasOwn(settings.recipients.forms, id) ? { recipients: { ...settings.recipients, forms: routesWithout(id, settings) } } : {})
  };
}

/**
 * Whether an address gets the answers or only a notice that something arrived.
 * The API sends answers to people who can read this site's submissions.
 * Undefined when that can't be told from here.
 */
export function addressReach(address: string, members: MembersView | undefined, siteSlug: string): "full" | "notice" | undefined {
  if (!members) return undefined;
  const same = ({ email }: { email: string }) => normalizeAddress(email) === normalizeAddress(address);
  if (members.agencyAdmins.some(same)) return "full";
  const member = members.members.find(same);
  if (member?.role !== "admin") return "notice";
  // Newer than the pinned package: a member may open only some of the workspace's sites.
  const access = (member as { access?: { projects: string[]; sites: string[] } }).access;
  if (!access || access.sites.includes(siteSlug)) return "full";
  return access.projects.length ? undefined : "notice";
}

/** "hello@studio.example and 2 more", or that nobody gets an email. */
export function addressSummary(addresses: readonly string[]): string {
  const [first, ...rest] = addresses;
  return first ? first + (rest.length ? ` and ${rest.length} more` : "") : "Nobody yet";
}
