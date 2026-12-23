// Minimal dependency-free CSV parse/serialize. Handles quoted fields,
// embedded separators and newlines, and escaped double-quotes (""). Reads
// commas, semicolons or tabs, whichever fits the first rows.

const BOM = "﻿";

export type CsvTable = {
  headers: string[];
  rows: Array<Record<string, string>>;
  warnings: string[];
  /** CSV record numbers, including the header and any skipped blank records. */
  rowNumbers: number[];
  errors: string[];
};

/**
 * UTF-8, UTF-16 with its mark, or Windows-1252, which Excel on Windows writes. A few bad bytes
 * in a UTF-8 file spoil only their own letters (`UNREADABLE`), never every accent in the file.
 */
export function decodeCsv(bytes: ArrayBuffer): string {
  const [first, second, third] = new Uint8Array(bytes);
  const marked = first === 0xff && second === 0xfe ? "utf-16le" : first === 0xfe && second === 0xff ? "utf-16be" : null;
  if (marked) return new TextDecoder(marked).decode(bytes);
  const text = new TextDecoder().decode(bytes);
  if (first === 0xef && second === 0xbb && third === 0xbf) return text;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Windows-1252 accents are next to never valid UTF-8, so letters that are say which file this is.
    const accents = text.match(/[^\0-\x7f]/g) ?? [];
    const spoiled = accents.filter((letter) => letter === UNREADABLE).length;
    return accents.length - spoiled >= spoiled ? text : new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Stands where a letter couldn't be read. */
export const UNREADABLE = "\ufffd";

const SEPARATORS = { ",": "comma", ";": "semicolon", "\t": "tab" };
type Separator = keyof typeof SEPARATORS;

/** How many cells this separator, outside quotes, makes of each of the first rows. */
function cellCounts(source: string, separator: string): number[] {
  const counts = [1];
  let inQuotes = false;
  let blank = true;
  for (const char of source) {
    if (char === '"') inQuotes = !inQuotes;
    if (char === "\n" && !inQuotes) {
      if (blank) continue;
      if (counts.length === 10) return counts;
      counts.push(1);
      blank = true;
      continue;
    }
    blank = false;
    if (char === separator && !inQuotes) counts[counts.length - 1] += 1;
  }
  if (blank && counts.length > 1) counts.pop();
  return counts;
}

/**
 * The separator that splits the first rows into as many cells as the header row, then the
 * one that makes the most columns. A comma wins a tie, or when the rows below hold neither other.
 */
function separatorOf(source: string): Separator {
  let best: { separator: Separator; matching: number; columns: number } = { separator: ",", matching: 0, columns: 1 };
  for (const separator of Object.keys(SEPARATORS) as Separator[]) {
    const [columns, ...rows] = cellCounts(source, separator);
    if (columns < 2 || (rows.length && rows.every((cells) => cells < 2))) continue;
    const matching = rows.filter((cells) => cells === columns).length;
    if (matching > best.matching || (matching === best.matching && columns > best.columns)) best = { separator, matching, columns };
  }
  return best.separator;
}

/** One header cell that still looks like several, such as `Name|Role`. */
export function unsplitHeader({ records }: CsvRecords): boolean {
  const [header] = records;
  return header?.length === 1 && /[|;\t]/.test(header[0]) && records.slice(1).some(([cell]) => /[|;\t]/.test(cell ?? ""));
}

function parseRows(text: string): { rows: string[][]; errors: string[] } {
  const source = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let afterQuote = false;
  const errors: string[] = [];
  const separator = separatorOf(source);

  for (let i = 0; i < source.length; i++) {
    const char = source[i];

    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
          afterQuote = true;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      if (field.length > 0 || afterQuote) {
        errors.push(`Row ${rows.length + 1} contains an unexpected quote. Quote the entire cell and escape inner quotes as two double quotes.`);
      }
      inQuotes = true;
    } else if (char === separator) {
      row.push(field);
      field = "";
      afterQuote = false;
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      afterQuote = false;
    } else {
      if (afterQuote) {
        errors.push(`Row ${rows.length + 1} contains text after a closing quote. Separate cells with a ${SEPARATORS[separator]}.`);
        afterQuote = false;
      }
      field += char;
    }
  }

  if (inQuotes) {
    errors.push(`Row ${rows.length + 1} has an unclosed quoted cell.`);
  }

  row.push(field);
  rows.push(row);

  // Drop a trailing empty row produced by a final newline.
  if (rows.length && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === "") {
    rows.pop();
  }

  return { rows, errors: [...new Set(errors)] };
}

/** De-dupes and names headers so no two columns collide when built into a row object. */
function normalizeHeaders(rawHeaders: string[]): string[] {
  const seen = new Set<string>();

  return rawHeaders.map((rawHeader, index) => {
    const trimmed = rawHeader.trim();
    const base = trimmed || `Column ${index + 1}`;
    let name = base;
    let suffix = 2;
    while (seen.has(name)) {
      name = `${base} (${suffix++})`;
    }
    seen.add(name);
    return name;
  });
}

/** A CSV's records before any of them is taken as the header row. */
export type CsvRecords = { records: string[][]; errors: string[] };

export function readCsvRecords(text: string): CsvRecords {
  const withoutBom = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const { rows: records, errors } = parseRows(withoutBom);
  return { records, errors };
}

/** Takes the export's formula guard off again: it is never part of the value. (Submission backups don't use it.) */
export function withoutFormulaGuards({ records, errors }: CsvRecords): CsvRecords {
  return { records: records.map((cells) => cells.map((cell) => cell.replace(GUARDED, ""))), errors };
}

/**
 * Builds the import table. With `header` (the default) the first record names
 * the columns; without it every record is data and the columns are called
 * “Column 1”, “Column 2”, … Row numbers always count CSV records from 1.
 */
export function tableFromRecords({ records, errors }: CsvRecords, { header = true }: { header?: boolean } = {}): CsvTable {
  if (records.length === 0) {
    return { headers: [], rows: [], warnings: [], rowNumbers: [], errors };
  }

  const width = Math.max(...records.map((cells) => cells.length));
  const headers = header ? normalizeHeaders(records[0]) : normalizeHeaders(Array.from({ length: width }, () => ""));
  const firstDataRecord = header ? 1 : 0;
  const warnings: string[] = [];
  const rowNumbers: number[] = [];
  const rows = records
    .slice(firstDataRecord)
    .map((cells, index) => ({ cells, number: index + firstDataRecord + 1 }))
    .filter(({ cells }) => cells.some((cell) => cell.trim() !== ""))
    .map(({ cells, number }) => {
      rowNumbers.push(number);
      if (cells.length > headers.length) {
        warnings.push(`Row ${number} has ${cells.length} cells but there are only ${headers.length} columns; extra cells were ignored.`);
      }

      const row: Record<string, string> = {};
      headers.forEach((name, headerIndex) => {
        row[name] = cells[headerIndex] ?? "";
      });
      return row;
    });

  return { headers, rows, warnings, rowNumbers, errors };
}

export function parseCsv(text: string): CsvTable {
  return tableFromRecords(readCsvRecords(text));
}

/** Apostrophes already in front of such a character count too, so the import can't mistake them for the guard. */
const NEEDS_GUARD = /^'*[=+\-@\t\r\n]/;
/** Exactly what the export guards: one apostrophe comes off again on import. */
const GUARDED = /^'(?='*[=+\-@\t\r\n])/;

export function escapeCsvCell(value: unknown): string {
  if (typeof value === "number") {
    return String(value);
  }

  const text = value === null || value === undefined ? "" : String(value);
  // Neutralize formula injection: a leading =, +, -, @, tab, or CR would be
  // interpreted as a formula by Excel/Sheets when the cell is opened.
  const safe = NEEDS_GUARD.test(text) ? `'${text}` : text;

  return /["\r\n\t,;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  const body = [headers, ...rows].map((cells) => cells.map(escapeCsvCell).join(",")).join("\n");
  return `${BOM}${body}`;
}
