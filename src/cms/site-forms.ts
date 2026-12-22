import { formTypes, isCustomFormId } from "@three-acts/sdk/forms";
import { choiceProblems, customIdFrom, fieldKeyFrom, isRenamed, labelProblem, repeatedNames, type Choice } from "../lib/field-keys";

/** A form's extra questions. Every form also asks for a name and an email address. */
export type SiteFormFieldType = "text" | "textarea" | "email" | "boolean" | "select";
export type SiteFormField = { key: string; label: string; type: SiteFormFieldType; required?: boolean; options?: Choice[] };
export type SiteFormDefinition = { id: string; label: string; fields: SiteFormField[]; enabled?: boolean };
/** A form's own list replaces the default one. An empty list sends nothing. */
export type FormRecipients = { default: string[]; forms: Record<string, string[]> };
export type SeenForm = { id: string; count: number; lastAt: string };
export type SiteFormSettings = {
  version: number;
  definitions: SiteFormDefinition[];
  recipients: FormRecipients;
  /** Nothing is stored here, and the developer's own setting decides who is emailed. Saving any addresses replaces it for every form. */
  environmentInbox?: true;
  /** Every form with stored submissions, whether or not it has a definition. */
  seen: SeenForm[];
};
export type SiteFormsPatch = { expectedVersion: number; definitions?: SiteFormDefinition[]; recipients?: FormRecipients };

/** What a site holds. Source has no limits to compare it with. */
export type SiteUsage = { records: number; bytes: number; submissions: number };

export const MAX_FORMS = 16;
export const MAX_FORM_FIELDS = 16;
export const MAX_RECIPIENTS = 5;
/** Undefined forms past the site's limit are stored together under this ID. */
export const OTHER_FORMS_ID = "custom-other-forms";

const reservedKeys = new Set(["email", "name", "website", "form", "fields", "revision", "prototype"]);

export function isFormFieldKey(key: string): boolean {
  return /^[a-z][A-Za-z0-9]{0,31}$/.test(key) && !reservedKeys.has(key) && !Object.hasOwn(Object.prototype, key);
}

export function newFormFieldKey(label: string, fields: readonly SiteFormField[]): string {
  return fieldKeyFrom(label, (key) => isFormFieldKey(key) && !fields.some((field) => field.key === key));
}

/** `taken` includes forms the site already sends, so a new form never adopts another form's submissions. */
export function newFormId(label: string, taken: readonly string[]): string {
  return customIdFrom(label, 48, (id) => id !== OTHER_FORMS_ID && !taken.includes(id));
}

/** Problems by place: `label`, a field's key, or its choices after that. Checks only what's new or different from the saved form. */
export function formProblems(form: SiteFormDefinition, saved: readonly SiteFormDefinition[]): Record<string, string> {
  const problems: Record<string, string> = {};
  const before = saved.find(({ id }) => id === form.id);
  if (isRenamed(form.label, before)) {
    const others = saved.filter(({ id }) => id !== form.id);
    const label = labelProblem(form.label, "Give the form a name.") ?? (repeatedNames([...others, form], (entry) => entry === form).has(form) ? `You already have a form called ${form.label.trim()}.` : undefined);
    if (label) problems.label = label;
  }
  const savedFields = new Map(before?.fields.map((field) => [field.key, field]));
  const renamed = ({ key, label }: SiteFormField) => isRenamed(label, savedFields.get(key));
  const repeated = repeatedNames(form.fields, renamed);
  for (const field of form.fields) {
    const problem = (renamed(field) ? labelProblem(field.label, "Enter a question.") : undefined) ?? (repeated.has(field) ? "This form already asks that." : undefined);
    if (problem) problems[field.key] = problem;
    const options = savedFields.get(field.key)?.options;
    if (field.type === "select" && JSON.stringify(field.options) !== JSON.stringify(options ?? null)) Object.assign(problems, choiceProblems(field.key, field.options, options));
  }
  return problems;
}

export function definitionsProblem(definitions: readonly SiteFormDefinition[], saved: readonly SiteFormDefinition[] = []): string | undefined {
  if (definitions.length > MAX_FORMS) return `Define up to ${MAX_FORMS} forms.`;
  if (new Set(definitions.map(({ id }) => id)).size !== definitions.length ||
    definitions.some(({ id }) => !isCustomFormId(id) || id === OTHER_FORMS_ID)) return "Each form must use a unique custom- slug of up to 48 characters.";
  for (const form of definitions) {
    if (form.fields.length > MAX_FORM_FIELDS) return `A form may contain up to ${MAX_FORM_FIELDS} configured fields.`;
    if (new Set(form.fields.map(({ key }) => key)).size !== form.fields.length || form.fields.some(({ key }) => !isFormFieldKey(key))) {
      return "Form fields must use unique, non-reserved camelCase keys.";
    }
    const [problem] = Object.values(formProblems(form, saved.filter(({ id }) => id === form.id)));
    if (problem) return problem;
  }
}

export const normalizeAddress = (value: string) => value.trim().toLowerCase();

export function addressProblem(value: string, list: readonly string[]): string | undefined {
  const email = normalizeAddress(value);
  if (!/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email) || email.length > 254) return "This address isn’t complete.";
  if (list.includes(email)) return "This address is already in the list.";
  if (list.length >= MAX_RECIPIENTS) return `Add up to ${MAX_RECIPIENTS} addresses.`;
}

/** The refusal and the field the API names with it, or undefined. */
export function recipientsProblem(recipients: FormRecipients): { field: string; message: string } | undefined {
  for (const [id, list] of [["default", recipients.default] as const, ...Object.entries(recipients.forms)]) {
    const field = id === "default" ? "recipients.default" : `recipients.forms.${id}`;
    if (id === OTHER_FORMS_ID) return { field: "recipients.forms", message: "Other forms use the default addresses." };
    if (id !== "default" && !isCustomFormId(id) && !formTypes.some((type) => type === id)) return { field: "recipients.forms", message: "Unknown form ID." };
    for (const [index, email] of list.entries()) {
      const message = addressProblem(email, list.slice(0, index));
      if (message) return { field, message };
    }
  }
}
