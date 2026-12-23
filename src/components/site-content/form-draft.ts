import type { MembersView } from "@three-acts/authoring/agency";
import { formTypes } from "@three-acts/sdk/forms";
import type { FieldTypeOption } from "../field-builder/field-types";
import { formNameFromId } from "../forms/submissions";
import {
  addressProblem, formProblems, newFormFieldKey, newFormId, normalizeAddress, OTHER_FORMS_ID,
  type FormRecipients, type SiteFormDefinition, type SiteFormField, type SiteFormFieldType, type SiteFormSettings
} from "../../cms/site-forms";
import { keyedChoices, keyedFields, problemsByRow, type FieldDraft } from "../../lib/field-drafts";

/** Who hears about a form's messages: the site's default recipients, its own addresses, or no one. */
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
  /** Typed into the list but not added yet. Saving adds it. */
  typed: string;
};

export const questionTypes: FieldTypeOption[] = [
  { value: "text", label: "Short answer", icon: "text" },
  { value: "textarea", label: "Long answer", icon: "longText" },
  { value: "email", label: "Email address", icon: "email" },
  { value: "boolean", label: "Checkbox", icon: "toggle" },
  { value: "select", label: "Choice from a list", icon: "select" }
];

type FormRow = { id: string; label: string; state: "on" | "off" | "built-in" | "undefined"; count: number };

const builtIn: Record<string, string> = { contact: "Contact", newsletter: "Newsletter", inquiry: "Inquiry" };
const isBuiltIn = (id: string) => formTypes.some((type) => type === id);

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

export const emptyForm = (): FormDraft => ({ id: "", label: "", fields: [], enabled: true, defined: true, routing: "default", addresses: [], typed: "" });

export function formDraft(row: FormRow, { definitions, recipients }: SiteFormSettings): FormDraft {
  const definition = definitions.find(({ id }) => id === row.id);
  const own = recipients.forms[row.id];
  return {
    id: row.id, label: row.label, defined: Boolean(definition), enabled: definition?.enabled !== false,
    fields: (definition?.fields ?? []).map((field) => ({ ...field, uid: field.key })),
    routing: own === undefined ? "default" : own.length ? "own" : "none",
    addresses: own ?? [], typed: ""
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

/** The list as saving would store it: with what's typed, unless something is wrong with that. */
export function withTyped(addresses: string[], typed: string): { addresses: string[]; problem?: string } {
  if (!typed.trim()) return { addresses };
  const problem = addressProblem(typed, addresses);
  return problem ? { addresses, problem } : { addresses: [...addresses, normalizeAddress(typed)] };
}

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
    Object.assign(problems, problemsByRow(found, definition.fields.map(({ key }, index) => ({ place: key, uid: draft.fields[index].uid }))));
  }
  const own = withTyped(draft.addresses, draft.typed);
  if (draft.routing === "own" && (own.problem || !own.addresses.length)) problems.addresses = own.problem ?? "Add at least one address.";
  const route = draft.routing === "default" ? undefined : draft.routing === "own" ? own.addresses : [];
  const { default: usual, forms } = settings.recipients;
  // Sending addresses stores them, which replaces any the developer set up elsewhere. So only a real change is sent.
  const recipients = sameAddresses(route, forms[id]) ? undefined : { default: usual, forms: { ...routesWithout(id, settings), ...(route ? { [id]: route } : {}) } };
  return { id, definitions, ...(recipients ? { recipients } : {}), problems };
}

/** What to save for the default recipients, or undefined when they're the same. */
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
