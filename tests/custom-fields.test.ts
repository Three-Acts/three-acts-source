import assert from "node:assert/strict";
import { test } from "node:test";
import { toCollection } from "../src/cms/site-schema.ts";
import { parseCsv } from "../src/lib/csv.ts";
import { recordsToCsv } from "../src/lib/export-records.ts";
import { autoMapColumns, previewImport } from "../src/lib/import-preview.ts";
import { importedText, linkLabel, tableColumns } from "../src/lib/table-values.ts";
import type { CmsRecord, CmsRecordValue } from "../src/cms/types.ts";

const team = toCollection({ id: "custom-team", label: "Team", fields: [
  { key: "photo", label: "Photo", type: "image" }, { key: "cv", label: "CV", type: "file" }, { key: "intro", label: "Intro", type: "video" },
  { key: "contact", label: "Contact", type: "link" },
  { key: "office", label: "Office", type: "select", options: [{ value: "cape-town", label: "Cape Town" }] }
] });

function preview(row: Record<string, string>) {
  const headers = Object.keys(row);
  return previewImport({ headers, rows: [row], rowNumbers: [2] }, team, autoMapColumns(headers, team));
}

test("a spreadsheet written by hand fills images, files, videos, links and choices", () => {
  const { rows: [row], issues } = preview({
    Title: "Ada", Slug: "ada", Photo: "https://cdn.example/ada.jpg", CV: "https://cdn.example/ada.pdf", Intro: "https://cdn.example/ada.mp4",
    Contact: "ada@studio.example", Office: "cape town"
  });
  assert.deepEqual(issues, []);
  assert.equal(JSON.parse(String(row.photo)).src, "https://cdn.example/ada.jpg");
  assert.equal(JSON.parse(String(row.cv)).src, "https://cdn.example/ada.pdf");
  assert.equal(JSON.parse(String(row.intro)).src, "https://cdn.example/ada.mp4");
  assert.equal(JSON.parse(String(row.contact)).href, "mailto:ada@studio.example");
  assert.equal(row.office, "cape-town");
  assert.equal(JSON.parse(String(preview({ Title: "A", Slug: "a", Contact: "+27 21 555 0123" }).rows[0].contact)).href, "tel:+27215550123");
});

test("the import preview reads like the spreadsheet, not like the database", () => {
  const { rows: [row] } = preview({ Title: "Ada", Slug: "ada", Photo: "https://cdn.example/ada.jpg", Contact: "ada@studio.example", Office: "cape town" });
  const shown = ["photo", "contact", "office"].map((key) => importedText(team.fields.find((field) => field.key === key)!, String(row[key])));
  assert.deepEqual(shown, ["https://cdn.example/ada.jpg", "ada@studio.example", "Cape Town"]);
});

test("values that can't be used are reported on their row", () => {
  const { issues } = preview({ Title: "Ada", Slug: "ada", Contact: "#team", Office: "Paris" });
  assert.deepEqual(issues.map(({ row, field }) => [row, field]), [[2, "Contact"], [2, "Office"]]);
});

test("an export imports again unchanged", () => {
  const { rows: [values] } = preview({ Title: "Ada", Slug: "ada", Photo: "https://cdn.example/ada.jpg", Contact: "ada@studio.example", Office: "Cape Town", CV: "/files/ada.pdf" });
  const record = { id: "1", values, publishStatus: "draft", createdAt: "2026-01-01", modifiedAt: "2026-01-01" } as unknown as CmsRecord;
  const table = parseCsv(recordsToCsv(team, [record]));
  const again = previewImport(table, team, autoMapColumns(table.headers, team));
  assert.deepEqual(again.issues, []);
  for (const key of ["photo", "cv", "contact", "office"]) assert.equal(again.rows[0][key], values[key]);
});

test("the table adds two short fields to a custom collection and leaves others alone", () => {
  assert.deepEqual(tableColumns(team).map(({ key }) => key), ["title", "photo", "cv", "publishStatus", "modifiedAt"]);
  const other = { ...team, id: "articles" };
  assert.equal(tableColumns(other), other.listColumns);
  const notes = toCollection({ id: "custom-notes", label: "Notes", fields: [{ key: "body", label: "Body", type: "textarea" }, { key: "on", label: "On", type: "datetime" }] });
  assert.deepEqual(tableColumns(notes)[1], { key: "on", label: "On", valueType: "datetime" });
});

test("a link reads as its destination", () => {
  const field = team.fields.find(({ key }) => key === "contact") as Parameters<typeof linkLabel>[1];
  const label = (value: CmsRecordValue) => linkLabel(value, field);
  assert.equal(label(JSON.stringify({ type: "email", href: "mailto:ada@studio.example" })), "ada@studio.example");
  assert.equal(label(JSON.stringify({ type: "file", href: "https://cdn.example/x/1.pdf", fileName: "Menu.pdf" })), "Menu.pdf");
  assert.equal(label("https://www.example.com/"), "example.com");
  assert.equal(label(null), "");
});
