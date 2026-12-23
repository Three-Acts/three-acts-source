import type { CmsCollectionSummary, CmsRecord } from "../../cms/types";
import type { FieldDraft, FieldValues } from "../../lib/field-drafts";
import { parseSubmissionSnapshot, type Answer } from "../../lib/form-submission";
import type { FieldTypeOption } from "../field-builder/field-types";

/** Every question a form's messages answer, in the order they first came up. */
export function answersByQuestion(messages: readonly CmsRecord[]): Map<string, Answer[]> {
  const answers = new Map<string, Answer[]>();
  for (const { values } of messages) {
    for (const answer of parseSubmissionSnapshot(values.customFields)?.fields ?? []) {
      const known = answers.get(answer.key);
      if (known) known.push(answer);
      else answers.set(answer.key, [answer]);
    }
  }
  return answers;
}

/** What a question's answers hold, as far as changing its type goes. */
export const answerValues = (answers: readonly Answer[]): FieldValues => ({
  paragraphs: answers.some(({ value }) => typeof value === "string" && /[\r\n]/.test(value)),
  empty: false
});

function answerType(answers: Answer[]): FieldTypeOption["value"] {
  const every = (matches: (value: Answer["value"]) => boolean) => answers.every(({ value }) => matches(value));
  if (answers.some(({ optionLabel, value }) => optionLabel !== undefined || Array.isArray(value))) return "select";
  if (every((value) => typeof value === "boolean")) return "boolean";
  if (every((value) => typeof value === "number")) return "number";
  if (every((value) => typeof value === "string" && /^\S+@\S+\.\S+$/.test(value))) return "email";
  return answerValues(answers).paragraphs ? "textarea" : "text";
}

/** What the website's own forms ask besides a name and an email address. */
const websiteQuestions = [["company", "text"], ["phone", "text"], ["message", "textarea"], ["attachment", "file"], ["briefName", "file"]] as const;

/** What a form set up in the website asks, as far as its messages show. */
export function askedQuestions(collection: CmsCollectionSummary, messages: readonly CmsRecord[]): FieldDraft[] {
  const label = (key: string) => key === "briefName" ? "Project brief" : collection.fields.find((field) => field.key === key)?.label ?? key;
  return [
    ...websiteQuestions.filter(([key]) => messages.some(({ values }) => values[key])).map(([key, type]) => ({ uid: key, key, label: label(key), type })),
    ...[...answersByQuestion(messages)].map(([key, answers]) => ({ uid: `answer-${key}`, key, label: answers[0].label, type: answerType(answers) }))
  ];
}
