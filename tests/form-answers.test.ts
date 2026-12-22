import assert from "node:assert/strict";
import { test } from "node:test";
import { collectionRegistry } from "@three-acts/authoring/cms";
import type { CmsCollectionSummary, CmsRecord } from "../src/cms/types";
import { answersByQuestion, answerValues, askedQuestions } from "../src/components/forms/answers.ts";

const forms = collectionRegistry.find(({ id }) => id === "form-submissions") as unknown as CmsCollectionSummary;
const message = (fields: object[], values: Record<string, string> = {}) => ({
  id: "m", publishStatus: "not_published", createdAt: "", modifiedAt: "",
  values: { ...values, ...(fields.length ? { customFields: JSON.stringify({ formLabel: "Job application", fields }) } : {}) }
}) as unknown as CmsRecord;

const messages = [
  message([{ key: "role", label: "Role", value: "Barista" }, { key: "years", label: "Years", value: 3 }, { key: "days", label: "Days", value: ["Mon"] }]),
  message([{ key: "role", label: "Role", value: "Roaster\nor barista" }, { key: "own", label: "Own transport", value: true }, { key: "size", label: "Size", value: "l", optionLabel: "Large" }, { key: "contact", label: "Referee", value: "ref@b.co" }])
];

test("answers are gathered by question, and say whether a one-line answer still fits them", () => {
  const answers = answersByQuestion(messages);
  assert.deepEqual([...answers.keys()], ["role", "years", "days", "own", "size", "contact"]);
  assert.deepEqual(answerValues(answers.get("role")!), { paragraphs: true, empty: false });
  assert.deepEqual(answerValues(answers.get("size")!), { paragraphs: false, empty: false });
});

test("a form set up in the website shows the questions its messages answer", () => {
  assert.deepEqual(askedQuestions(forms, messages).map(({ label, type }) => [label, type]), [
    ["Role", "textarea"], ["Years", "number"], ["Days", "select"], ["Own transport", "boolean"], ["Size", "select"], ["Referee", "email"]
  ]);
  const contact = askedQuestions(forms, [message([], { message: "Hello", company: "Cedar" }), message([], { message: "Hi" })]);
  assert.deepEqual(contact.map(({ key, type }) => [key, type]), [["company", "text"], ["message", "textarea"]]);
  assert.deepEqual(askedQuestions(forms, []), []);
});
