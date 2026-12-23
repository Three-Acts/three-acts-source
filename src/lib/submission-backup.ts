import type { CmsCollection, CmsRecord, CmsRecordValue } from "../cms/types";
import { toCsv, type CsvRecords } from "./csv";

const MARKER = "Three Acts backup";
const VERSION = "v1";
const FORMS = "form-submissions";

export function submissionCell(key: string, value: CmsRecordValue): CmsRecordValue {
  if ((key === "replyConsent" || key === "marketingConsent") && !value) return "unconfirmed";
  return value;
}

/** A tagged JSON scalar cannot start with a formula character. JSON also protects
 * literal apostrophes and embedded CRs from spreadsheet and CSV normalisation. */
export function submissionBackup(collection: CmsCollection, records: CmsRecord[]): string {
  if (collection.id !== FORMS) throw new Error("Backups are only available for form submissions.");
  const fields = collection.fields.filter((field) => field.key !== "briefName" &&
    (field.key === "customFields" || (!field.readOnly && field.type !== "readonly")));
  return toCsv([MARKER, VERSION, FORMS], [
    fields.map(({ key }) => key),
    ...records.map(({ values }) => fields.map(({ key }) => "v:" + JSON.stringify(submissionCell(key, values[key]) ?? null)))
  ]);
}

export function readSubmissionBackup(csv: CsvRecords, collection: CmsCollection): CsvRecords | null {
  const [marker, headers, ...rows] = csv.records;
  if (marker?.[0] !== MARKER) return null;
  if (marker.length !== 3 || marker[1] !== VERSION || marker[2] !== FORMS || collection.id !== FORMS) {
    throw new Error("Choose a supported Three Acts submission backup in Forms.");
  }
  if (csv.errors.length || !headers?.includes("form") || !headers.includes("submittedBy") || !headers.includes("email") ||
      headers.some((key) => !collection.fields.some((field) => field.key === key)) || new Set(headers).size !== headers.length) {
    throw new Error("The backup columns are damaged or unsupported. Choose the original backup.");
  }
  if (!rows.length) throw new Error("This backup has no submissions. Choose a backup with at least one submission.");
  const decoded = rows.map((cells, index) => {
    try {
      if (headers.length !== cells.length) throw new Error();
      return cells.map((cell) => {
        if (!cell.startsWith("v:")) throw new Error();
        const value: unknown = JSON.parse(cell.slice(2));
        if (value !== null && !["string", "boolean", "number"].includes(typeof value)) throw new Error();
        return String(value ?? "");
      });
    } catch {
      throw new Error(`Submission ${index + 1} in the backup is damaged. Choose the original backup.`);
    }
  });
  return { records: [headers, ...decoded], errors: [] };
}
