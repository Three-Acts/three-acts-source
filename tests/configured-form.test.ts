import assert from "node:assert/strict";
import { test } from "node:test";
import { collectionRegistry } from "@three-acts/authoring/cms";
import { emailHref, formLabel, listedForms } from "../src/components/forms/submissions";
import { submissionImport } from "../src/components/import/area-imports";
import { answerText, parseSubmissionSnapshot } from "../src/lib/form-submission";
import type { CmsCollectionSummary, CmsRecord } from "../src/cms/types";
import { parseCsv } from "../src/lib/csv";
import { recordsToCsv } from "../src/lib/export-records";
import { autoMapColumns, previewImport } from "../src/lib/import-preview";

const base = collectionRegistry.find(({ id }) => id === "form-submissions")!;
const forms = base.fields.some(({ key }) => key === "customFields") ? base : {
  ...base,
  fields: [...base.fields, { key: "customFields", label: "Configured answers", type: "readonly" as const }]
};
const snapshot = { formLabel: "Historic tour", fields: [{ key: "time", label: "Tour time", value: "am", optionLabel: "Morning" }] };

test("parse historic configured answers without using live form labels or interpreting strings as markup", () => {
  assert.deepEqual(parseSubmissionSnapshot(JSON.stringify(snapshot)), snapshot);
  assert.equal(parseSubmissionSnapshot(JSON.stringify({ ...snapshot, fields: [snapshot.fields[0], snapshot.fields[0]] })), null);
  const unsafe = "<b>Private answer</b>";
  assert.equal(parseSubmissionSnapshot(JSON.stringify({ ...snapshot, fields: [{ ...snapshot.fields[0], value: unsafe }] }))?.fields[0].value, unsafe);
  assert.equal(parseSubmissionSnapshot("{'malformed':true}"), null);
  assert.equal(emailHref("user?subject=other@example.test"), "mailto:user%3Fsubject%3Dother@example.test");
});

test("Forms backup preview maps the answer snapshot and preserves a retired form ID", () => {
  const headers = ["submittedBy", "email", "form", "customFields", "submissionId"];
  const valid = { headers, rows: [{ submittedBy: "Former visitor", email: "person@example.test", form: "custom-retired", customFields: JSON.stringify(snapshot), submissionId: "old" }], rowNumbers: [2] };
  const setup = submissionImport("Contact", "contact");
  const target = { ...forms, fields: forms.fields.filter(({ key }) => setup.fieldKeys.includes(key)) };
  const mapping = autoMapColumns(headers, target);
  const preview = previewImport(valid, target, mapping, [], undefined, { checkRow: setup.checkRow });
  assert.deepEqual(preview.issues, []);
  assert.equal(preview.rows[0].form, "custom-retired");
  assert.equal(preview.rows[0].customFields, JSON.stringify(snapshot));
  assert.equal(preview.rows[0].submissionId, undefined);
  const invalid = { ...valid, rows: [{ ...valid.rows[0], customFields: "malformed" }] };
  assert.deepEqual(previewImport(invalid, target, mapping).issues.map(({ field }) => field), ["Configured answers"]);
  const formless = { ...preview.rows[0], form: "" };
  assert.equal(setup.checkRow(formless)[0]?.field, "Configured answers", "answers can't go into a form that has no questions");
  assert.deepEqual(submissionImport("New tour", "custom-new-tour").checkRow(formless), []);
});

const sent = { formLabel: "Job application", fields: [
  { key: "days", label: "Available days", value: ["Monday", "Friday"] }, { key: "years", label: "Years", value: 0 },
  { key: "own", label: "Own transport", value: true }, { key: "email", label: "Email", value: "=SUM(1)" }
] };

test("number and list answers are read, and damaged ones are refused", () => {
  assert.deepEqual(parseSubmissionSnapshot(JSON.stringify(sent))?.fields.map(answerText), ["Monday, Friday", "0", "Yes", "=SUM(1)"]);
  const many = Array.from({ length: 41 }, (_, index) => ({ key: `k${index}`, label: "Q", value: 1 }));
  assert.equal(parseSubmissionSnapshot(JSON.stringify({ formLabel: "F", fields: many.slice(1) }))?.fields.length, 40);
  assert.equal(parseSubmissionSnapshot(JSON.stringify({ formLabel: "F", fields: many })), null);
  for (const value of [{ a: 1 }, [["a"]], null]) assert.equal(parseSubmissionSnapshot(JSON.stringify({ formLabel: "F", fields: [{ key: "a", label: "A", value }] })), null);
});

test("the CSV has a readable column per question, and still imports as the same submission", () => {
  const record = (id: string, customFields: string) => ({ id, publishStatus: "not_published", createdAt: "", modifiedAt: "", values: { submittedBy: "Visitor", email: "a@b.co", form: "custom-job", customFields } }) as unknown as CmsRecord;
  const table = parseCsv(recordsToCsv(forms, [record("1", JSON.stringify(sent)), record("2", "")]));
  assert.deepEqual(table.headers.slice(-4), ["Answer: Available days", "Answer: Years", "Answer: Own transport", "Answer: Email"]);
  assert.equal(table.rows[0]["Answer: Available days"], "Monday, Friday");
  assert.equal(table.rows[0]["Answer: Email"], "'=SUM(1)");
  assert.equal(table.rows[1]["Answer: Years"], "");
  assert.equal(table.headers[Number(autoMapColumns(table.headers, forms).email)], "email");
});

test("a form without a definition is listed by a readable name", () => {
  const collection = forms as unknown as CmsCollectionSummary;
  const listed = listedForms(collection, new Map([["custom-job-application", 3], ["contact", 1]]));
  assert.deepEqual(listed.at(-1), { label: "Job application", value: "custom-job-application" });
  assert.equal(formLabel(collection, "custom-job-application"), "Job application");
  assert.equal(formLabel(collection, "contact"), "Contact");
});
