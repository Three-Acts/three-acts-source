import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeCsv, parseCsv, toCsv, UNREADABLE, unsplitHeader, readCsvRecords } from "../src/lib/csv.ts";

const bytes = (...parts: Array<string | number>) => new Uint8Array(parts.flatMap((part) => typeof part === "number" ? [part] : [...new TextEncoder().encode(part)])).buffer;

test("a file that isn’t UTF-8 is read as Excel on Windows saves it", () => {
  // é, ’, £ and – as Windows-1252 bytes.
  assert.equal(decodeCsv(bytes("Zo", 0xe9, " O", 0x92, "Brien ", 0xa3, "5 ", 0x96)), "Zoé O’Brien £5 –");
  assert.equal(decodeCsv(bytes("Zoé O’Brien")), "Zoé O’Brien");
  assert.equal(decodeCsv(new Uint8Array([0xff, 0xfe, 0x41, 0, 0xe9, 0]).buffer), "Aé");
});

test("a bad byte in a UTF-8 file spoils its own letter only", () => {
  assert.equal(decodeCsv(bytes("Zoé, Ünal, ", 0xe9, "!")), `Zoé, Ünal, ${UNREADABLE}!`);
  assert.equal(decodeCsv(bytes("Zoé, caf", 0xc3)), `Zoé, caf${UNREADABLE}`, "cut off mid-letter");
  assert.equal(decodeCsv(bytes(0xef, 0xbb, 0xbf, "Caf", 0xe9)), `Caf${UNREADABLE}`, "marked as UTF-8");
});

test("the rows decide between separators the header leaves open", () => {
  const headers = (text: string) => parseCsv(text).headers;
  assert.deepEqual(headers("Sizes (S;M;L),Name\nS,Mug\nM,Cup\n"), ["Sizes (S;M;L)", "Name"]);
  assert.deepEqual(headers("Tags (a;b;c),Name\nx;y;z,Mug\nx;y;w,Cup\n"), ["Tags (a;b;c)", "Name"], "a comma that fits as well");
  assert.deepEqual(headers("Notes; internal\nFine\n"), ["Notes; internal"]);
  assert.deepEqual(headers("Name;Price, excl;Size, cm\nMug;1,50;20\nCup;2;30\n"), ["Name", "Price, excl", "Size, cm"]);
  assert.deepEqual(headers("Name;Role\n\nZoé;Editor, in chief\n"), ["Name", "Role"]);
  assert.deepEqual(headers("Name;Role\n"), ["Name", "Role"], "no rows yet");
});

test("semicolons and tabs separate columns when the header row uses them", () => {
  for (const separator of [";", "\t"]) {
    const table = parseCsv(["Name", "Role"].join(separator) + `\n"A${separator}B"${separator}Editor, in chief\n`);
    assert.deepEqual(table.headers, ["Name", "Role"]);
    assert.deepEqual(table.rows, [{ Name: `A${separator}B`, Role: "Editor, in chief" }]);
    assert.deepEqual(table.errors, []);
  }
});

test("a comma wins a tie, and separators inside quotes don’t count", () => {
  assert.deepEqual(parseCsv("a;b,c\n1,2\n").headers, ["a;b", "c"]);
  assert.deepEqual(parseCsv('"a;b;c",d\n1,2\n').headers, ["a;b;c", "d"]);
});

test("an export keeps one column a column, whatever it holds", () => {
  const table = parseCsv(toCsv(["One; two; three"], [["x; y"]]));
  assert.deepEqual(table.headers, ["One; two; three"]);
});

test("a header that still can’t be split is noticed", () => {
  assert.equal(unsplitHeader(readCsvRecords("Name|Role\nA|B\n")), true);
  assert.equal(unsplitHeader(readCsvRecords("Name\nA\n")), false);
  assert.equal(unsplitHeader(readCsvRecords(toCsv(["a|b", "c"], []))), false);
});
