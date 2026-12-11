import assert from "node:assert/strict";
import { test } from "node:test";
import { collectionRegistry } from "@three-acts/authoring/cms";
import { emailHref } from "../src/components/forms/submissions";
import { submissionImport } from "../src/components/import/area-imports";
import { parseSubmissionSnapshot } from "../src/lib/form-submission";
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
  const setup = submissionImport();
  const target = { ...forms, fields: forms.fields.filter(({ key }) => setup.fieldKeys.includes(key)) };
  const mapping = autoMapColumns(headers, target);
  const preview = previewImport(valid, target, mapping, [], undefined, { checkRow: setup.checkRow });
  assert.deepEqual(preview.issues, []);
  assert.equal(preview.rows[0].form, "custom-retired");
  assert.equal(preview.rows[0].customFields, JSON.stringify(snapshot));
  assert.equal(preview.rows[0].submissionId, undefined);
  const invalid = { ...valid, rows: [{ ...valid.rows[0], customFields: "malformed" }] };
  assert.deepEqual(previewImport(invalid, target, mapping).issues.map(({ field }) => field), ["Configured answers"]);
  assert.equal(submissionImport("New tour", "custom-new-tour").checkRow(preview.rows[0])[0]?.field, "Form");
  assert.equal(submissionImport("Contact", "contact").checkRow(preview.rows[0])[0]?.field, "Configured answers");
});
