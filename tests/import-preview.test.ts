import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { collectionRegistry, type CmsCollection } from "@three-acts/authoring/cms";
import { parseCsv, readCsvRecords, toCsv, withoutFormulaGuards } from "../src/lib/csv.ts";
import { autoMapColumns, previewImport, unmappedTitleField } from "../src/lib/import-preview.ts";

const collection: CmsCollection = {
  id: "import-test", label: "Import tests", tableName: "import_tests", titleField: "title",
  fields: [
    { key: "title", label: "Title", type: "text", required: true },
    { key: "slug", label: "Slug", type: "slug", required: true },
    { key: "featured", label: "Featured", type: "boolean" },
    { key: "count", label: "Count", type: "number" },
    { key: "date", label: "Date", type: "datetime" },
    { key: "kind", label: "Kind", type: "select", options: [{ label: "Guide", value: "guide" }] },
    { key: "id", label: "Item ID", type: "readonly" },
    { key: "total", label: "Total", type: "number", readOnly: true }
  ],
  listColumns: [{ key: "title", label: "Title" }]
};

describe("CSV import preview", () => {
  it("round-trips multiline text and converts exported booleans/numbers for the REST contract", () => {
    const csv = toCsv(["title", "slug", "featured", "count", "date", "kind", "id", "total"], [
      ['A, quoted "title"\nSecond line', "quoted-title", true, 4.5, "2026-11-06T10:00:00.000Z", "guide", "injected-id", 100]
    ]);
    const table = parseCsv(csv);
    const mapping = autoMapColumns(table.headers, collection);
    const preview = previewImport(table, collection, mapping);
    assert.deepEqual(preview.issues, []);
    assert.deepEqual(table.errors, []);
    assert.deepEqual(preview.rows, [{ title: 'A, quoted "title"\nSecond line', slug: "quoted-title", featured: true, count: 4.5, date: "2026-11-06T10:00:00.000Z", kind: "guide" }]);
    assert.equal(mapping.id, undefined);
    assert.equal(mapping.total, undefined);
  });

  it("takes off only the apostrophe the export added against formulas", () => {
    const values = ["=1+1", "-30% sale", "@name", "+27", "'=typed", "'quoted'", "plain"];
    const csv = toCsv(["title"], values.map((value) => [value]));
    assert.ok(csv.includes("\n'=1+1") && csv.includes("\n''=typed"), "formula characters stay guarded");
    assert.deepEqual(withoutFormulaGuards(readCsvRecords(csv)).records.slice(1).map(([cell]) => cell), values);
  });

  it("reports exact row and field for typed errors, preserving skipped blank record numbers", () => {
    const table = parseCsv("title,slug,featured,count,date,kind\nValid,valid,true,5,,guide\n\nBad,bad,treu,NaN,not-a-date,missing");
    const preview = previewImport(table, collection, autoMapColumns(table.headers, collection));
    assert.deepEqual(table.rowNumbers, [2, 4]);
    assert.deepEqual(preview.issues.map(({ row, field }) => ({ row, field })), [
      { row: 4, field: "Featured" }, { row: 4, field: "Count" }, { row: 4, field: "Date" }, { row: 4, field: "Kind" }
    ]);
  });

  it("reads a number as a spreadsheet shows it, and refuses one it would have to guess at", () => {
    const table = parseCsv('title,count\nA,"1,299.50"\nB,"$1,299"\nC,"12,5"\nD,1.10\nE,12 apples\nF,12 MIL\nG,"1\n299"\n');
    const preview = previewImport(table, collection, autoMapColumns(table.headers, collection));
    assert.deepEqual(preview.issues.map(({ row, field }) => ({ row, field })), [6, 7, 8].map((row) => ({ row, field: "Count" })));
    assert.deepEqual(preview.rows.slice(0, 4).map((row) => Number(row.count)), [1299.5, 1299, 12.5, 1.1]);
  });

  it("allows incomplete unpublished drafts but reports which rows need content", () => {
    const table = parseCsv("title\nA new article");
    const preview = previewImport(table, collection, autoMapColumns(table.headers, collection));
    assert.deepEqual(preview.issues, []);
    assert.equal(preview.incompleteCount, 1);
    assert.deepEqual(preview.rows, [{ title: "A new article" }]);
  });

  it("detects duplicate unique values in the CSV before any writes", () => {
    const table = parseCsv("title,slug\nFirst,same\nSecond,same");
    const preview = previewImport(table, collection, autoMapColumns(table.headers, collection));
    assert.deepEqual(preview.issues, [{ row: 3, field: "Slug", message: "Slug duplicates row 2. Each value must be unique." }]);
  });

  it("uses column indexes so a header cannot collide with the ignore option", () => {
    const table = parseCsv("__ignore__,title\nContent,A title");
    const mapping = autoMapColumns(table.headers, collection);
    mapping.title = "0";
    assert.equal(previewImport(table, collection, mapping).rows[0].title, "Content");
  });
});

describe("CSV import mapping and references", () => {
  it("maps a Webflow-style Name column to the title, ignoring case, spaces and punctuation", () => {
    const table = parseCsv("NAME,slug,Item Kind,Published-At\nA,a,guide,");
    const mapping = autoMapColumns(table.headers, { ...collection, fields: [...collection.fields, { key: "publishedAt", label: "Published at", type: "datetime" }] });
    assert.equal(mapping.title, "0");
    assert.equal(mapping.slug, "1");
    assert.equal(mapping.publishedAt, "3");
  });

  it("maps Title to a field named name, and never maps one column to two fields", () => {
    const named: CmsCollection = { ...collection, titleField: "name", fields: [{ key: "name", label: "Name", type: "text", required: true }, { key: "headline", label: "Title", type: "text" }] };
    assert.deepEqual(autoMapColumns(["Title"], named), { name: "-1", headline: "0" });
    assert.deepEqual(autoMapColumns(["title"], { ...named, fields: [named.fields[0]] }), { name: "0" });
  });

  it("names the unmapped title field so the dialog can warn about Untitled records", () => {
    const table = parseCsv("slug\na");
    assert.equal(unmappedTitleField(collection, autoMapColumns(table.headers, collection), table.headers.length)?.label, "Title");
    const titled = parseCsv("Name\nA");
    assert.equal(unmappedTitleField(collection, autoMapColumns(titled.headers, collection), titled.headers.length), null);
  });

  it("flags reference values that match no record, suggesting the stored value for a title", () => {
    const articles = collectionRegistry.find((candidate) => candidate.id === "articles")!;
    const table = parseCsv("title,author\nOne,nobody\nTwo,Maya Rosenberg\nThree,maya-rosenberg");
    const authors = new Map([["author", new Map([["maya-rosenberg", "Maya Rosenberg"]])]]);
    const preview = previewImport(table, articles, autoMapColumns(table.headers, articles), [], authors);
    assert.deepEqual(preview.issues.filter((issue) => issue.field === "Author").map(({ row, message }) => ({ row, message })), [
      { row: 2, message: "Author “nobody” matches no author." },
      { row: 3, message: "Author “Maya Rosenberg” matches no author by its stored value. Use “maya-rosenberg”." }
    ]);
    // Without a loaded target, nothing is called missing.
    assert.equal(previewImport(table, articles, autoMapColumns(table.headers, articles)).issues.filter((issue) => issue.field === "Author").length, 0);
  });
});

describe("malformed CSV protection", () => {
  it("reports unclosed quoted cells instead of silently accepting truncated data", () => {
    assert.match(parseCsv('title,slug\n"Unclosed,some-slug').errors[0], /Row 2.*unclosed/);
  });

  it("reports text after a closing quote", () => {
    assert.match(parseCsv('title\n"Quoted"extra').errors[0], /Row 2.*after a closing quote/);
  });

  it("keeps duplicate and already-suffixed headers distinct", () => {
    const table = parseCsv("title,title (2),title\nA,B,C");
    assert.deepEqual(table.headers, ["title", "title (2)", "title (3)"]);
    assert.deepEqual(table.rows[0], { title: "A", "title (2)": "B", "title (3)": "C" });
  });
});

describe("previewImport against existing records", () => {
  it("flags unique values already used by existing records on their row", () => {
  const table = parseCsv("name,slug\nGuides,guides\nNew one,new-one\n");
  const collection = collectionRegistry.find((item) => item.id === "article-categories")!;
  const existing = [{ id: "c1", publishStatus: "published" as const, createdAt: "", modifiedAt: "", values: { name: "Guides", slug: "guides" } }];
  const { issues } = previewImport(table, collection, autoMapColumns(table.headers, collection), existing);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].row, 2);
  assert.match(issues[0].message, /“guides” is already used by an existing record/);
  });
});


describe("data import completion", () => {
  it("blocks all missing required data values and applies declared defaults", () => {
    const collection = collectionRegistry.find((item) => item.id === "redirect-rules")!;
    const table = parseCsv("sourcePath,targetUrl\nold-path,/about\nmissing-target,\n");
    const preview = previewImport(table, collection, autoMapColumns(table.headers, collection));
    assert.equal(preview.rows[0].statusCode, "301");
    assert.deepEqual(preview.issues.map((issue) => [issue.row, issue.field]), [[3, "Target URL"]]);
    assert.equal(preview.incompleteCount, 0, "data imports cannot promise completion after import");
    const blank = parseCsv("sourcePath,targetUrl,statusCode\nold-path,/about,\n");
    const refusal = previewImport(blank, collection, autoMapColumns(blank.headers, collection));
    assert.match(refusal.issues[0].message, /Status code is required/);
  });
});

it("imports multiple boolean and reference values as arrays without scalar conversion", () => {
  const collection = { ...collectionRegistry.find(item => item.id === "clients")!, fields: [
    { key: "flags", label: "Flags", type: "boolean" as const, cardinality: "multiple" as const },
    { key: "clients", label: "Clients", type: "reference" as const, collectionId: "clients", cardinality: "multiple" as const }
  ] };
  const table = parseCsv('flags,clients\n"[true,false]","[""client-cedar""]"\n');
  const targets = new Map([["clients", new Map([["client-cedar", "Cedar House"]])]]);
  const result = previewImport(table, collection, autoMapColumns(table.headers, collection), [], targets);
  assert.deepEqual(result.issues, []);
  assert.equal(result.rows[0].flags, "[true,false]");
  assert.equal(result.rows[0].clients, '["client-cedar"]');
});

describe("CSV header row and column mapping", () => {
  it("reads a CSV with or without a header row", async () => {
    const { readCsvRecords, tableFromRecords } = await import("../src/lib/csv.ts");
    const records = readCsvRecords("Title,Slug\nFirst,first\nSecond,second\n");
    const withHeader = tableFromRecords(records);
    assert.deepEqual(withHeader.headers, ["Title", "Slug"]);
    assert.deepEqual(withHeader.rowNumbers, [2, 3]);
    const withoutHeader = tableFromRecords(records, { header: false });
    assert.deepEqual(withoutHeader.headers, ["Column 1", "Column 2"]);
    assert.deepEqual(withoutHeader.rows.map((row) => row["Column 1"]), ["Title", "First", "Second"]);
    assert.deepEqual(withoutHeader.rowNumbers, [1, 2, 3]);
  });

  it("guesses the header row from field names or from data-like values below", async () => {
    const { guessHeaderRow } = await import("../src/lib/import-preview.ts");
    assert.deepEqual(guessHeaderRow([["Title", "Slug", "Notes"], ["A", "a", "x"]], collection), { isHeader: true, matches: 2 });
    assert.equal(guessHeaderRow([["Headline", "Price"], ["Kettle", "12.50"]], collection).isHeader, true);
    assert.equal(guessHeaderRow([["Kettle", "12.50"], ["Mug", "4"]], collection).isHeader, false);
    assert.equal(guessHeaderRow([["Same", "Same"], ["a", "1"]], collection).isHeader, false);
    assert.equal(guessHeaderRow([], collection).isHeader, false);
  });

  it("maps columns to fields one-to-one", async () => {
    const { clearMapping, fieldForColumn, mapColumn } = await import("../src/lib/import-preview.ts");
    let mapping = clearMapping(collection);
    mapping = mapColumn(mapping, 0, "title");
    assert.equal(fieldForColumn(mapping, 0), "title");
    // Giving the title to another column releases the first.
    mapping = mapColumn(mapping, 1, "title");
    assert.equal(fieldForColumn(mapping, 0), null);
    assert.equal(fieldForColumn(mapping, 1), "title");
    // Pointing a column elsewhere stops the field it fed.
    mapping = mapColumn(mapping, 1, "slug");
    assert.equal(mapping.title, "-1");
    assert.equal(fieldForColumn(mapping, 1), "slug");
    mapping = mapColumn(mapping, 1, null);
    assert.equal(fieldForColumn(mapping, 1), null);
  });

  it("drops skipped rows with their row numbers", async () => {
    const { withoutSkippedRows } = await import("../src/lib/import-preview.ts");
    const table = parseCsv("title,slug\nA,a\nB,b\nC,c\n");
    const kept = withoutSkippedRows(table, new Set([1]));
    assert.deepEqual(kept.rows.map((row) => row.title), ["A", "C"]);
    assert.deepEqual(kept.rowNumbers, [2, 4]);
  });
});
