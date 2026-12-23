import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { collectionRegistry, type CmsCollection, type CmsRecord } from "@three-acts/authoring/cms";
import { seedCollections } from "@three-acts/authoring/cms/seed";
import { readCsvRecords, tableFromRecords, toCsv, withoutFormulaGuards } from "../src/lib/csv.ts";
import { recordsToCsv } from "../src/lib/export-records.ts";
import { autoMapColumns, previewImport } from "../src/lib/import-preview.ts";

const HOSTILE = [
  "=1+1", "+27 10 234", "-30% winter sale", "- first point\n- second point", "@handle", "\tindented",
  "'=already quoted", "''-twice", "'leading apostrophe", "' =spaced", "rock 'n' roll", '"quoted", with comma', "two\nlines"
];

/** What the CSV import makes of an export of these records. */
function reimport(collection: CmsCollection, records: CmsRecord[]) {
  const table = tableFromRecords(withoutFormulaGuards(readCsvRecords(recordsToCsv(collection, records))));
  return previewImport(table, collection, autoMapColumns(table.headers, collection)).rows;
}
const record = (values: CmsRecord["values"], index: number): CmsRecord =>
  ({ id: String(index), values, liveValues: null, publishStatus: "not_published", createdAt: "c", modifiedAt: "m" });

describe("CSV export, import and export again", () => {
  for (const collection of collectionRegistry) {
    const seeded = seedCollections[collection.id] ?? [];
    if (!seeded.length) continue;
    it(`keeps every text value of ${collection.id}`, () => {
      const textFields = collection.fields.filter((field) => ["text", "textarea", "tags"].includes(field.type) && !field.readOnly &&
        !("reference" in field && field.reference) && field.cardinality !== "multiple" &&
        // These are rewritten on import by design: discount codes are uppercased, consents default to "unconfirmed".
        !["customFields", "code", "replyConsent", "marketingConsent"].includes(field.key));
      const records = [
        ...seeded.map((item, index) => record(item.values, index)),
        ...HOSTILE.map((text, index) => record({ ...seeded[0].values, ...Object.fromEntries(textFields.map((field) => [field.key, text])) }, seeded.length + index))
      ];
      const once = reimport(collection, records);
      for (const field of textFields) {
        records.forEach(({ values }, index) => {
          const original = String(values[field.key] ?? "");
          // Tags are normalised by the field itself.
          if (field.type !== "tags") assert.equal(String(once[index][field.key] ?? ""), original, `${field.key}: ${JSON.stringify(original)}`);
        });
      }
      const again = reimport(collection, once.map(record));
      assert.deepEqual(again, once);
    });
  }
});

describe("a value that starts with a line break", () => {
  it("is guarded on the way out", () => {
    assert.equal(toCsv(["name"], [["\ncr"]]).split(/\r?\n/).slice(1).join("\n").startsWith(`"'\ncr"`), true);
  });

  it("comes back without the formula guard (returns read back as new lines)", () => {
    for (const value of ["\rcr", "\ncr"]) {
      const { records } = withoutFormulaGuards(readCsvRecords(toCsv(["name"], [[value]])));
      assert.equal(records[1][0], "\ncr");
    }
  });
});
