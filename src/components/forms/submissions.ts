import type { CmsCollectionSummary, CmsRecord, CmsRecordValue } from "../../cms/types";
import { recordNoun } from "../../lib/format";
import type { RecordFieldFilter } from "../../lib/record-query";

/** The field Forms splits submissions by. */
export const FORM_FIELD = "form";

export type FormOption = { label: string; value: string };

/** The site's forms, in the order the registry lists them. */
export function formOptions(collection: CmsCollectionSummary | undefined): FormOption[] {
  const field = collection?.fields.find(({ key }) => key === FORM_FIELD);
  return field && "options" in field && Array.isArray(field.options) ? field.options : [];
}

export function formLabel(collection: CmsCollectionSummary | undefined, value: CmsRecordValue | undefined): string {
  const option = formOptions(collection).find((candidate) => candidate.value === value);
  return option?.label ?? (typeof value === "string" ? value : "");
}

/** The panel's filter for one form, or null for every submission. */
export function formFilter(value: string | null): RecordFieldFilter | null {
  return value ? { key: FORM_FIELD, value } : null;
}

/** "All submissions", or the open form's name. */
export function submissionsTitle(collection: CmsCollectionSummary | undefined, filter: RecordFieldFilter | null): string {
  return filter ? formLabel(collection, filter.value) : "All submissions";
}

/** How many submissions each form has, keyed by form value. */
export function countByForm(records: readonly CmsRecord[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const record of records) {
    const value = String(record.values[FORM_FIELD] ?? "");
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

/**
 * What a table's footer calls its rows: "41 submissions", "1 discount code",
 * "12 of 40 articles". Form submissions are just submissions in Forms.
 */
export function recordCountLabel(collection: CmsCollectionSummary, shown: number, total: number): string {
  const noun = recordNoun(collection, total);
  return shown === total ? `${total} ${noun}` : `${shown} of ${total} ${noun}`;
}

/** "No — not opted in to marketing" — the consent a submission came with, said plainly. */
export function consentText(value: CmsRecordValue | undefined): string {
  return value === true ? "Yes — opted in to marketing" : "No — not opted in to marketing";
}

/** The footer note: which form it came from, and that it's read-only. */
export function submissionSourceNote(formName: string): string {
  return `Sent from the site’s ${formName ? `${formName.toLowerCase()} ` : ""}form. Submissions can’t be edited.`;
}

/** The delete confirmation's description. */
export function deleteSubmissionDescription(sender: string, hasAttachment: boolean): string {
  const owner = sender ? `${sender}’s` : "This";
  return hasAttachment
    ? `${owner} message and attachment are removed for good. This can’t be undone.`
    : `${owner} message is removed for good. This can’t be undone.`;
}

/** A `mailto:` that replies to the sender, quoting the form in the subject. */
export function replyHref(email: string, formName: string): string {
  const subject = formName ? `Re: your ${formName.toLowerCase()} form message` : "Re: your message";
  return `${emailHref(email)}?subject=${encodeURIComponent(subject)}`;
}

export function emailHref(email: string): string {
  return `mailto:${encodeURIComponent(email).replace(/%40/g, "@")}`;
}

/** "form-004-studio-portfolio.pdf" → "studio-portfolio.pdf": the site prefixes uploads with the submission id. */
export function attachmentName(url: string): string {
  const path = url.split(/[?#]/)[0];
  let last = path.slice(path.lastIndexOf("/") + 1) || url;
  try {
    last = decodeURIComponent(last);
  } catch {
    // A malformed escape: show the name as stored.
  }
  return last.replace(/^form-\d+-/, "") || last;
}

/** The empty state's line, naming the site's forms: "contact, newsletter and inquiry". */
export function noSubmissionsDescription(collection: CmsCollectionSummary | undefined): string {
  const names = formOptions(collection).map(({ label }) => label.toLowerCase());
  if (names.length === 0) return "Submissions arrive from the site’s forms.";
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `Submissions arrive from the site’s forms — ${list}.`;
}
