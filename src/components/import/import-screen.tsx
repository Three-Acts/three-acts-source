import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { ChangeEvent, ReactNode } from "react";
import { ArrowRightIcon, CaretLeftIcon, CaretRightIcon, FileTextIcon, ProhibitIcon, WarningCircleIcon } from "@phosphor-icons/react";
import type { CmsCollectionSummary, CmsField, CmsRecord, CmsRecordValue } from "../../cms/types";
import { useCmsBackend } from "../../cms/backend-context";
import { decodeCsv, readCsvRecords, tableFromRecords, UNREADABLE, unsplitHeader, withoutFormulaGuards, type CsvRecords } from "../../lib/csv";
import { readSubmissionBackup } from "../../lib/submission-backup";
import { supportsTransfer, transferLabel, type ReferenceTransfer } from "../../lib/reference-transfer";
import { ReferenceTransferPanel } from "./reference-transfer";
import {
  autoMapColumns,
  clearMapping,
  fieldForColumn,
  guessHeaderRow,
  importableFields,
  mapColumn,
  previewImport,
  unmappedTitleField,
  withoutSkippedRows,
  type ImportMapping,
  type ImportPreviewOptions,
  type ImportReferenceIndexes
} from "../../lib/import-preview";
import { isUniqueField, matchImportRows } from "@three-acts/authoring/cms";
import { buildReferenceLabelIndex } from "../../lib/reference-labels";
import { hasPublishWorkflow } from "../../lib/records";
import { importedText } from "../../lib/table-values";
import { cn } from "../../lib/class-names";
import { Bar, Button, buttonVariants, fileLabelFocusRing, IconButton, inputVariants, ScrollArea, Select, useToast, type SelectOption, type ToastOptions } from "../atoms";
import { FileDropZone, Toggle } from "../atoms/editor";
import { plural } from "../../lib/plural";

/** How one field reads in this import, where it differs from the collection ("Source path" → "From"). */
export type ImportFieldCopy = {
  label?: string;
  help?: string;
  type?: string;
  /** The import fills this in where the file doesn't, so no row needs it. */
  optional?: boolean;
  /** How the row preview shows a value (a date, an amount, an image's file name). */
  display?: (value: string) => string;
};

/** A value every row gets that isn't mapped from the file, shown read-only in the row preview (People's Status). */
export type ImportFixedField = { label: string; type: string; help?: string; value: string };

export type SubmissionReview = {
  file: string;
  backup: boolean;
  hasHeader: boolean;
  mapping: ImportMapping;
  skipped: number[];
};

type ImportScreenProps = {
  collection: CmsCollectionSummary;
  /** Creates the records; rejects with the reason when the import is refused. */
  onImport: (rows: Array<Record<string, CmsRecordValue>>, review?: SubmissionReview) => Promise<void>;
  /** Restores submissions: `onImport` also gets what was reviewed, so an import is never repeated by accident. */
  restoring?: boolean;
  /** Leaves the import (Cancel, the back arrow) for the collection. */
  onClose: () => void;
  /** Defaults to "Import into <collection>". */
  title?: string;
  /** The choose-file step's explanation. */
  intro?: string;
  /** What a row is ("person", "people"): names the row picker and the Import button. Defaults to Item / row. */
  noun?: { one: string; many: string };
  /** "Update" for an import that changes existing records. */
  verb?: "Import" | "Update";
  /** The fields a column can feed, in order. Defaults to every editable field. */
  fieldKeys?: readonly string[];
  fieldCopy?: Readonly<Record<string, ImportFieldCopy>>;
  fixedFields?: readonly ImportFixedField[];
  /** The records already there, when the caller has them (or `[]` to check none); otherwise they're loaded. */
  existing?: CmsRecord[];
  /** `false`: a unique value already in use isn't a problem (the server skips those rows). */
  checkExisting?: boolean;
  /**
   * Update mode: each row updates the record whose `field` matches (pages by
   * URL). Rows matching none are left out of the count; the server skips them.
   */
  match?: { field: string; normalize: (value: CmsRecordValue | undefined) => string };
} & ImportPreviewOptions;

type Step = "choose" | "header" | "map";
type HeaderChoice = "yes" | "no" | "unsure";

const typeLabels: Record<CmsField["type"], string> = {
  object: "Group",
  reference: "Reference",
  text: "Plain text",
  slug: "Slug",
  textarea: "Long text",
  number: "Number",
  boolean: "Switch",
  select: "Option",
  datetime: "Date",
  asset: "File URL",
  image: "Image",
  "image-gallery": "Image gallery",
  video: "Video",
  file: "File",
  link: "Link",
  readonly: "Read-only"
};

function typeLabel(field: CmsField) {
  if (field.type === "text" && field.reference) return "Reference";
  const label = typeLabels[field.type] ?? field.type;
  return field.cardinality === "multiple" ? `Multi-${label.toLowerCase()}` : label;
}

function displayValue(value: CmsRecordValue): string {
  if (value === true) return "Yes";
  if (value === false) return "No";
  return value === null || value === undefined ? "" : String(value);
}

type ToastKey = "file" | "format" | "extra-cells" | "unreadable" | "untitled" | "problems" | "failed";

/**
 * Toasts the screen owns, one per kind of message: pushing a kind again
 * updates its toast rather than stacking another, and `clear` dismisses it.
 * Base UI flushes toast changes synchronously, which React rejects inside an
 * effect, so every call runs on the next task.
 */
function useScreenToasts() {
  const toast = useToast();
  const ids = useRef(new Map<ToastKey, string>());
  const notify = useCallback((key: ToastKey, options: ToastOptions) => {
    window.setTimeout(() => {
      const existing = ids.current.get(key);
      const withClose: ToastOptions = { ...options, onClose: () => { if (ids.current.get(key) === id) ids.current.delete(key); options.onClose?.(); } };
      let id = existing ?? "";
      if (existing) toast.update(existing, withClose);
      else {
        id = toast.push(withClose);
        ids.current.set(key, id);
      }
    }, 0);
  }, [toast]);
  const clear = useCallback((...keys: ToastKey[]) => {
    window.setTimeout(() => {
      for (const key of keys) {
        const id = ids.current.get(key);
        ids.current.delete(key);
        if (id) toast.dismiss(id);
      }
    }, 0);
  }, [toast]);
  const clearAll = useCallback(() => clear(...ids.current.keys()), [clear]);
  return useMemo(() => ({ notify, clear, clearAll }), [clear, clearAll, notify]);
}

/**
 * CSV import as a screen in place of the collection's table. Three steps:
 * choose a file; confirm whether its first row is the header (so columns can
 * be matched to fields by name); then map and review side by side — columns
 * and the fields they feed on the left, the current row as it will import on
 * the right, one row at a time, where a row can be skipped. Nothing here
 * pushes the layout around: every failure is a toast that stays until it is
 * dismissed or no longer applies, and a bad value is marked on its own field.
 */
/** The collection as this import sees it: only the fields it offers, named as it names them. */
function importTarget(collection: CmsCollectionSummary, fieldKeys: readonly string[] | undefined, fieldCopy: ImportScreenProps["fieldCopy"]): CmsCollectionSummary {
  if (!fieldKeys && !fieldCopy) return collection;
  const chosen = fieldKeys ? fieldKeys.flatMap((key) => collection.fields.filter((field) => field.key === key)) : collection.fields;
  return {
    ...collection,
    fields: chosen.map((field) => {
      const copy = fieldCopy?.[field.key];
      return copy ? ({ ...field, ...(copy.label ? { label: copy.label } : {}), ...(copy.help !== undefined ? { helpText: copy.help } : {}), ...(copy.optional ? { required: false } : {}) } as CmsField) : field;
    })
  };
}

export function ImportScreen({
  collection: source,
  onImport,
  restoring,
  onClose,
  title: titleProp,
  intro,
  noun,
  verb = "Import",
  fieldKeys,
  fieldCopy,
  fixedFields,
  existing: givenExisting,
  checkExisting = true,
  match,
  transforms,
  createReferences,
  checkRow,
  imageLinks
}: ImportScreenProps) {
  const [backup, setBackup] = useState(false);
  const originalFile = useRef("");
  const collection = useMemo(() => importTarget(source, backup ? undefined : fieldKeys, fieldCopy), [backup, source, fieldKeys, fieldCopy]);
  const title = titleProp ?? `Import into ${source.label}`;
  const [transfer, setTransfer] = useState<ReferenceTransfer>();
  const [referenceAttempt, setReferenceAttempt] = useState(0);
  const options = useMemo<ImportPreviewOptions>(() => ({ transforms, createReferences, checkRow, imageLinks, transfer }), [checkRow, createReferences, imageLinks, transforms, transfer]);
  const id = useId();
  const [step, setStep] = useState<Step>("choose");
  const [records, setRecords] = useState<CsvRecords | null>(null);
  const [headerChoice, setHeaderChoice] = useState<HeaderChoice>("yes");
  const [mapping, setMapping] = useState<ImportMapping>({});
  const [skipped, setSkipped] = useState<ReadonlySet<number>>(new Set());
  const [rowIndex, setRowIndex] = useState(0);
  const [isImporting, setIsImporting] = useState(false);
  const fileRead = useRef(0);
  // The control that opened this screen is gone, and on closing it comes back.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
    return () => {
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) document.querySelector<HTMLElement>('[data-toolbar-action="import"]')?.focus();
      });
    };
  }, []);
  const importInFlight = useRef(false);
  const fields = useMemo(() => importableFields(collection), [collection]);
  const publishable = hasPublishWorkflow(collection);
  const { data } = useCmsBackend();
  const toasts = useScreenToasts();
  const { clearAll } = toasts;
  // Current records, so the preview can flag unique values (slugs) already in
  // use. Best effort: if they can't be loaded the server still refuses them.
  const [loadedExisting, setExisting] = useState<CmsRecord[] | undefined>(undefined);
  const existing = givenExisting ?? loadedExisting;
  // Update mode matches rows to these records, so their values aren't "already used".
  const uniqueAgainst = match || !checkExisting ? undefined : existing;
  // Reference targets (authors, categories, …), so the preview flags a value
  // that matches no record. Also best effort: targets that fail to load are skipped.
  const [referenceIndexes, setReferenceIndexes] = useState<ImportReferenceIndexes | undefined>(undefined);

  const guess = useMemo(() => (records ? guessHeaderRow(records.records, collection) : null), [records, collection]);
  const hasHeader = headerChoice === "yes" || (headerChoice === "unsure" && Boolean(guess?.isHeader));
  const table = useMemo(() => (records ? tableFromRecords(records, { header: hasHeader }) : null), [records, hasHeader]);
  // Every row as it would import (for the row preview), and the rows that will
  // import (skips removed: their values, the issues that block, the count).
  const shown = useMemo(() => (table ? previewImport(table, collection, mapping, uniqueAgainst, referenceIndexes, options) : null), [table, collection, mapping, uniqueAgainst, referenceIndexes, options]);
  const preview = useMemo(
    () => (table ? previewImport(withoutSkippedRows(table, skipped), collection, mapping, uniqueAgainst, referenceIndexes, options) : null),
    [table, skipped, collection, mapping, uniqueAgainst, referenceIndexes, options]
  );
  // Update mode: the record each shown row updates (null: no match, so it's skipped).
  const matchedRecords = useMemo(
    () => (match && shown ? matchImportRows(existing ?? [], match.field, shown.rows, match.normalize) : null),
    [existing, match, shown]
  );

  useEffect(() => {
    if (givenExisting) return;
    let current = true;
    data.listRecords(collection.id).then(({ records: loaded }) => { if (current) setExisting(loaded); }).catch(() => undefined);
    return () => { current = false; };
  }, [collection.id, data, givenExisting]);

  useEffect(() => {
    const referenceFields = fields.flatMap((field) => field.type === "reference" ? [{ key: field.key, collectionId: field.collectionId, valueField: "$id" }] : field.type === "text" && field.reference ? [{ key: field.key, ...field.reference }] : []);
    if (!referenceFields.length) return;
    let current = true;
    data.listCollections()
      .then((collections) => Promise.all(referenceFields.map(async ({ key, collectionId, valueField }) => {
        const target = collections.find((candidate) => candidate.id === collectionId);
        if (!target) return null;
        try {
          const { records: loaded } = await data.listRecords(collectionId);
          return [key, buildReferenceLabelIndex(target, loaded, valueField)] as const;
        } catch {
          return null;
        }
      })))
      .then((entries) => { if (current) setReferenceIndexes(new Map(entries.filter((entry) => entry !== null))); })
      .catch(() => { if (current) setReferenceIndexes(new Map()); });
    return () => { current = false; };
  }, [data, fields, referenceAttempt]);

  // The screen's messages belong to it: leaving dismisses them.
  useEffect(() => () => clearAll(), [clearAll]);

  const rowCount = table?.rows.length ?? 0;
  // checkExisting false: rows whose unique value is already used (a redirect's From path) are left
  // out by the import, so they're left out of the count and say so in the preview.
  const takenRows = useMemo(() => {
    if (checkExisting || !existing || !shown) return null;
    const unique = collection.fields.filter(isUniqueField);
    if (unique.length === 0) return null;
    const used = new Map(unique.map((field) => [field.key, new Set(existing.map((record) => record.values[field.key]).filter((value) => value !== "" && value !== null && value !== undefined))]));
    return shown.rows.map((row) => unique.find((field) => used.get(field.key)?.has(row[field.key]))?.key ?? null);
  }, [checkExisting, collection.fields, existing, shown]);
  const takenCount = takenRows ? takenRows.filter((key, index) => key && !skipped.has(index)).length : 0;
  // Update mode counts pages, not rows: two URLs for the same page update it once.
  const importCount = matchedRecords
    ? new Set(matchedRecords.flatMap((record, index) => (record && !skipped.has(index) ? [record.id] : []))).size
    : Math.max(0, (preview?.rows.length ?? 0) - takenCount);
  const mappedCount = preview?.mappedFields.length ?? 0;
  const formatErrors = table?.errors ?? [];
  // Row indexes with problems (skipped rows never block), in file order.
  const problemRows = useMemo(() => {
    if (!table || !preview) return [];
    const numbers = new Set(preview.issues.map((issue) => issue.row));
    return table.rowNumbers.flatMap((number, index) => (numbers.has(number) ? [index] : []));
  }, [preview, table]);
  const unmappedTitle = step === "map" && table ? unmappedTitleField(collection, mapping, table.headers.length) : null;
  const current = Math.min(rowIndex, Math.max(rowCount - 1, 0));
  const nextProblem = problemRows.find((index) => index > current) ?? problemRows[0];

  // A file that doesn't parse cleanly says so once, and again only when the file changes.
  const firstFormatError = formatErrors[0];
  const formatErrorCount = formatErrors.length;
  useEffect(() => {
    if (!firstFormatError) {
      toasts.clear("format");
      return;
    }
    toasts.notify("format", {
      tone: "error",
      emphasis: "tinted",
      title: "This file’s format needs fixing",
      description: formatErrorCount > 1 ? `${firstFormatError} (and ${plural(formatErrorCount - 1, "more problem")})` : firstFormatError
    });
  }, [firstFormatError, formatErrorCount, toasts]);

  const firstWarning = table?.warnings[0];
  const warningCount = table?.warnings.length ?? 0;
  useEffect(() => {
    if (!firstWarning || step !== "map") return;
    toasts.notify("extra-cells", {
      tone: "warning",
      title: warningCount > 1 ? `${plural(warningCount, "row has", "rows have")} extra cells` : "A row has extra cells",
      description: firstWarning,
      duration: 8000
    });
  }, [firstWarning, step, toasts, warningCount]);

  // A warning, not a blocker: untitled drafts can be named after import.
  const untitledLabel = unmappedTitle?.label;
  useEffect(() => {
    if (!untitledLabel) {
      toasts.clear("untitled");
      return;
    }
    toasts.notify("untitled", {
      tone: "warning",
      title: `No column feeds ${untitledLabel}`,
      description: `Rows will import as “Untitled”. Map a column to ${untitledLabel}, or name them after import.`
    });
  }, [toasts, untitledLabel]);

  // Problems found when Import was pressed clear themselves once fixed or skipped.
  useEffect(() => {
    if (problemRows.length === 0 && formatErrorCount === 0) toasts.clear("problems");
  }, [formatErrorCount, problemRows.length, toasts]);

  function handleFile(file: File | undefined) {
    if (!file) return;
    const readId = ++fileRead.current;
    const reader = new FileReader();
    reader.onerror = () => {
      if (fileRead.current === readId) toasts.notify("file", { tone: "error", emphasis: "tinted", title: "Couldn’t read that file", description: "Choose it again or try another CSV." });
    };
    reader.onload = () => {
      if (fileRead.current !== readId) return;
      const text = decodeCsv(reader.result as ArrayBuffer);
      const parsed = readCsvRecords(text);
      let decoded: CsvRecords | null = null;
      try {
        decoded = readSubmissionBackup(parsed, source);
      } catch (error) {
        toasts.notify("file", { tone: "error", emphasis: "tinted", title: "Can’t restore this backup", description: error instanceof Error ? error.message : "Choose the original backup file." });
        return;
      }
      if (!parsed.records.some((cells) => cells.some((cell) => cell.trim()))) {
        toasts.notify("file", { tone: "error", emphasis: "tinted", title: "That file has no columns", description: `“${file.name}” is empty. Choose a CSV with a row of values.` });
        return;
      }
      if (unsplitHeader(parsed)) {
        toasts.notify("file", { tone: "error", emphasis: "tinted", title: "The columns couldn’t be told apart", description: `Save “${file.name}” as CSV, with commas between the columns, then choose it again.` });
        return;
      }
      toasts.clear("file", "problems", "failed", "untitled", "extra-cells", "unreadable");
      if (text.includes(UNREADABLE)) {
        toasts.notify("unreadable", { tone: "warning", title: "Some letters couldn’t be read", description: `They show as ${UNREADABLE} in the preview. Correct them in the file, or after importing.` });
      }
      originalFile.current = restoring ? text : "";
      setBackup(Boolean(decoded));
      setTransfer(undefined);
      const read = decoded ?? withoutFormulaGuards(parsed);
      setRecords(read);
      // Start from the likelier answer; the editor confirms it on the next step.
      setHeaderChoice(decoded || guessHeaderRow(read.records, collection).isHeader ? "yes" : "no");
      setMapping(decoded ? autoMapColumns(decoded.records[0], source) : {});
      setSkipped(new Set());
      setRowIndex(0);
      setStep(decoded ? "map" : "header");
    };
    reader.readAsArrayBuffer(file);
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    handleFile(event.target.files?.[0]);
    event.target.value = "";
  }

  function continueToMapping() {
    if (!table) return;
    // Header names let columns match fields by name; without them every column starts unmapped.
    setMapping(hasHeader ? autoMapColumns(table.headers, collection) : clearMapping(collection));
    setSkipped(new Set());
    setRowIndex(0);
    setStep("map");
  }

  async function handleImport() {
    if (!table || !preview || importInFlight.current) return;
    if (formatErrorCount) {
      toasts.notify("problems", { tone: "error", emphasis: "tinted", title: "Fix the file before importing", description: firstFormatError });
      return;
    }
    if (problemRows.length) {
      const first = problemRows.find((index) => index >= current) ?? problemRows[0];
      toasts.notify("problems", {
        tone: "error",
        emphasis: "tinted",
        title: `${plural(problemRows.length, "row has", "rows have")} problems`,
        description: `Fix the mapping or skip ${problemRows.length === 1 ? "it" : "them"}, then import. Nothing was imported.`,
        actions: [{ label: problemRows.length === 1 ? "Show the row" : "Show next problem", onClick: () => setRowIndex(first) }]
      });
      setRowIndex(first);
      return;
    }
    importInFlight.current = true;
    setIsImporting(true);
    toasts.clear("failed", "problems");
    try {
      await onImport(preview.rows, !restoring ? undefined : {
        file: originalFile.current, backup, hasHeader, mapping, skipped: [...skipped].sort((a, b) => a - b)
      });
    } catch (error) {
      toasts.notify("failed", {
        tone: "error",
        emphasis: "tinted",
        title: "Import failed",
        description: error instanceof Error ? error.message : "Check the mapped values and try again.",
        actions: !restoring && !transfer ? [{ label: "Try again", onClick: () => void handleImport() }] : undefined
      });
    } finally {
      importInFlight.current = false;
      setIsImporting(false);
    }
  }

  const close = () => {
    if (!importInFlight.current) onClose();
  };

  const replaceFile = (
    <label className={cn(buttonVariants({ variant: "ghost" }), "cursor-pointer", fileLabelFocusRing)}>
      Replace file
      <input accept=".csv,text/csv" aria-label="Replace CSV file" className="sr-only" disabled={isImporting} onChange={chooseFile} type="file" />
    </label>
  );

  const header = (actions: ReactNode, middle?: ReactNode) => (
    <Bar
      end={
        <div className="flex items-center gap-2">
          {middle}
          {actions}
        </div>
      }
      render={<header />}
      start={<h1 className="m-0 min-w-0 truncate rounded-cms-sm text-ui-lg font-semibold text-cms-text outline-none focus-visible:ring-2 focus-visible:ring-cms-accent" ref={heading} tabIndex={-1}>{title}</h1>}
    />
  );

  if (step === "choose" || !records || !table) {
    return (
      <section aria-label={title} className="flex min-h-0 min-w-0 flex-1 flex-col">
        {header(<Button onClick={close}>Cancel</Button>)}
        <div className="grid flex-1 place-items-center overflow-auto p-6">
          <div className="grid w-full max-w-xl gap-4 text-center">
            <p className="m-0 text-ui text-cms-muted">{intro ?? `Choose a CSV, confirm its header row, map its columns to fields, and review the rows before creating new ${publishable ? "unpublished " : ""}records. Existing records are never updated.`}</p>
            <FileDropZone
              accept=".csv,text/csv"
              icon={<FileTextIcon aria-hidden="true" className="text-cms-muted" size={16} />}
              inputId={`${id}-file`}
              onFiles={(files) => handleFile(files[0])}
              onRejected={() => toasts.notify("file", { tone: "error", emphasis: "tinted", title: "That isn’t a CSV file", description: "Choose a .csv file exported from a spreadsheet or another CMS." })}
              subtitle="or click to browse for a file"
              title="Drag a CSV here"
            />
          </div>
        </div>
      </section>
    );
  }

  if (step === "header") {
    const width = Math.max(...records.records.slice(0, 6).map((cells) => cells.length));
    const columns = Array.from({ length: width }, (_, index) => index);
    return (
      <section aria-label={title} className="flex min-h-0 min-w-0 flex-1 flex-col">
        {header(
          <>
            {replaceFile}
            <Button onClick={close}>Cancel</Button>
            <Button onClick={continueToMapping} variant="primary">
              Continue
              <ArrowRightIcon aria-hidden="true" size={13} />
            </Button>
          </>
        )}
        <ScrollArea className="flex min-h-0 flex-1 flex-col" viewportClassName="min-h-0 flex-1">
          {/* Centred in the space below the header, like the choose-file step. */}
          <div className="flex min-h-full flex-col justify-center">
          <div className="mx-auto grid w-full max-w-5xl grid-cols-[16rem_minmax(0,1fr)] items-start gap-6 p-6 text-ui">
            <fieldset className="m-0 grid min-w-0 gap-3 border-0 p-0">
              <legend className="mb-1 text-ui-lg font-semibold text-cms-text">Is the first row the header?</legend>
              <p className="m-0 text-cms-muted">A header row names the columns, so they can be matched to fields for you.</p>
              <div aria-label="First row" className="grid gap-0.5" role="radiogroup">
                <RadioOption checked={headerChoice === "yes"} label="Yes, it names the columns" name={`${id}-header`} onSelect={() => setHeaderChoice("yes")} />
                <RadioOption checked={headerChoice === "no"} label={`No, it’s the first ${noun?.one ?? "item"}`} name={`${id}-header`} onSelect={() => setHeaderChoice("no")} />
                <RadioOption checked={headerChoice === "unsure"} label="I’m not sure" name={`${id}-header`} onSelect={() => setHeaderChoice("unsure")} />
              </div>
              {headerChoice === "unsure" && guess ? (
                <p className="m-0 text-cms-subtle" role="status">
                  {guess.isHeader
                    ? guess.matches
                      ? `${plural(guess.matches, "of its names matches a field", "of its names match fields")}, so it will be used as the header.`
                      : "Its cells read like column names over the values below, so it will be used as the header."
                    : "Its cells read like values, so it will be imported as an item."}
                </p>
              ) : null}
            </fieldset>
            <div aria-label="The file’s first rows" className="min-w-0 overflow-x-auto rounded-cms border border-cms-line-strong" role="region" tabIndex={0}>
              <table className="w-full border-collapse text-left text-ui">
                {hasHeader ? null : (
                  <thead className="bg-cms-surface text-cms-subtle">
                    <tr>{columns.map((column) => <th className="w-37 max-w-37 min-w-37 whitespace-nowrap px-3 py-2 font-medium" key={column} scope="col">Column {column + 1}</th>)}</tr>
                  </thead>
                )}
                <tbody>
                  {/* The header row (when there is one) and four sample rows. */}
                  {records.records.slice(0, hasHeader ? 5 : 4).map((cells, index) => {
                    const isHeaderRow = hasHeader && index === 0;
                    return (
                      <tr className={cn("border-t border-cms-line first:border-t-0", isHeaderRow ? "bg-cms-raised font-medium text-cms-text" : "text-cms-muted")} key={index}>
                        {columns.map((column) => (
                          <td className={cn("w-37 max-w-37 min-w-37 truncate px-3 py-2", isHeaderRow && "border-b border-cms-line")} key={column} title={cells[column] ?? ""}>{cells[column] ?? ""}</td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          </div>
        </ScrollArea>
      </section>
    );
  }

  // --- Map and review ---------------------------------------------------------
  const shownRow = shown?.rows[current];
  const rowNumber = table.rowNumbers[current];
  const isSkipped = skipped.has(current);
  const rowIssues = isSkipped ? [] : (preview?.issues.filter((issue) => issue.row === rowNumber) ?? []);
  const mappedKeys = new Set(preview?.mappedFields.map((field) => field.key) ?? []);
  const columnOf = (key: string) => {
    const index = Number(mapping[key] ?? -1);
    return index >= 0 ? table.headers[index] : undefined;
  };
  const setSkip = (skip: boolean) => setSkipped((previous) => {
    const next = new Set(previous);
    if (skip) next.add(current);
    else next.delete(current);
    return next;
  });

  // Every row can be picked directly; the list marks rows with problems and skipped rows.
  const problemSet = new Set(problemRows);
  const one = noun?.one ?? "item";
  const rowOptions: SelectOption[] = table.rows.map((_, index) => ({
    label: `${one.charAt(0).toUpperCase()}${one.slice(1)} ${index + 1}`,
    value: String(index),
    trailing: skipped.has(index) ? (
      <span className="shrink-0 text-ui text-cms-subtle">Skipped</span>
    ) : problemSet.has(index) ? (
      <span className="flex shrink-0 items-center gap-1 text-ui text-cms-danger">
        <span aria-hidden="true" className="size-1.5 rounded-full bg-cms-danger" />
        Problem
      </span>
    ) : undefined
  }));

  const pager = (
    <span className="flex items-center gap-0.5 border-r border-cms-line pr-2">
      <span aria-live="polite" className="sr-only">{`${one.charAt(0).toUpperCase()}${one.slice(1)} ${current + 1} of ${rowCount}`}</span>
      <Select
        ariaLabel={`${one.charAt(0).toUpperCase()}${one.slice(1)} to preview`}
        className="w-42"
        onValueChange={(next) => setRowIndex(Number(next))}
        options={rowOptions}
        renderValue={(option) => `Show ${option.label.charAt(0).toLowerCase()}${option.label.slice(1)} of ${rowCount}`}
        size="sm"
        value={String(current)}
      />
      <IconButton aria-label={`Previous ${one}`} disabled={current === 0} onClick={() => setRowIndex(current - 1)} size="sm">
        <CaretLeftIcon aria-hidden="true" size={14} />
      </IconButton>
      <IconButton aria-label={`Next ${one}`} disabled={current >= rowCount - 1} onClick={() => setRowIndex(current + 1)} size="sm">
        <CaretRightIcon aria-hidden="true" size={14} />
      </IconButton>
      {problemRows.length && nextProblem !== undefined ? (
        <Button aria-label={`Show the next row with problems (${plural(problemRows.length, "row")})`} onClick={() => setRowIndex(nextProblem)} variant="ghost">
          <WarningCircleIcon aria-hidden="true" className="text-cms-danger" size={13} />
          {plural(problemRows.length, "problem row")}
        </Button>
      ) : null}
    </span>
  );

  return (
    <section aria-label={title} className="flex min-h-0 min-w-0 flex-1 flex-col">
      {header(
        <>
          <Button disabled={isImporting} onClick={close}>Cancel</Button>
          <Button disabled={isImporting || mappedCount === 0 || importCount === 0} onClick={() => void handleImport()} variant="primary">
            {isImporting ? (verb === "Update" ? "Updating…" : "Importing…") : `${verb} ${noun ? plural(importCount, noun.one, noun.many) : plural(importCount, "row")}`}
          </Button>
        </>,
        pager
      )}
      {/* Field mapping is capped at 480px; the row preview takes the rest. */}
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,30rem)_minmax(0,1fr)] text-ui">
        <section aria-labelledby={`${id}-mapping`} className="flex min-h-0 flex-col border-r border-cms-line">
          <Bar
            end={backup ? replaceFile : <Button disabled={isImporting || mappedCount === 0} onClick={() => setMapping(clearMapping(collection))} variant="ghost">Clear all</Button>}
            render={<header />}
            start={<h2 className="m-0 text-ui font-semibold" id={`${id}-mapping`}>{backup ? "Backup fields" : "Field mapping"}</h2>}
          />
          <ScrollArea className="flex min-h-0 flex-1 flex-col" viewportClassName="min-h-0 flex-1">
            {supportsTransfer(fields) ? (
              <ReferenceTransferPanel
                disabled={isImporting}
                fields={fields}
                indexes={referenceIndexes}
                mapping={mapping}
                onChange={setTransfer}
                onRetry={() => setReferenceAttempt((attempt) => attempt + 1)}
                table={withoutSkippedRows(table, skipped)}
                transfer={transfer}
              />
            ) : null}
            {backup ? (
              <div className="grid gap-2 border-b border-cms-line bg-cms-surface p-3">
                <p className="m-0 font-medium text-cms-text">Three Acts submission backup</p>
                <p className="m-0 text-cms-muted">Original fields and forms are matched automatically. Review the restored values and skip any rows you want to leave out.</p>
                <p className="m-0 text-cms-subtle" role="status">{importCount} of {rowCount} selected · {skipped.size} skipped</p>
              </div>
            ) : null}
            <ul aria-label="Columns" className="m-0 list-none p-0">
              {table.headers.map((name, column) => {
                const fieldKey = fieldForColumn(mapping, column);
                const sample = table.rows[current]?.[name] ?? "";
                const fieldLabel = fields.find((field) => field.key === fieldKey)?.label;
                const issue = fieldLabel ? rowIssues.find((item) => item.field === fieldLabel) : undefined;
                if (backup) return (
                  <li className="flex items-center gap-2 border-b border-cms-line px-3 py-2" key={name}>
                    <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", issue ? "bg-cms-danger" : "bg-cms-success")} />
                    <span className="min-w-0 flex-1 truncate text-cms-text">{fieldLabel ?? name}</span>
                    <span className={issue ? "text-cms-danger" : "text-cms-subtle"}>{issue ? "Check value" : name}</span>
                  </li>
                );
                return (
                  <li className="grid gap-1.5 border-b border-cms-line px-3 py-2.5" key={name}>
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", issue ? "bg-cms-danger" : fieldKey ? "bg-cms-success" : "bg-cms-track")} />
                      <span className="truncate font-medium text-cms-text">{name}</span>
                    </span>
                    <span className="grid grid-cols-2 gap-1.5">
                      <span className={cn(inputVariants({ tone: "display" }), "h-control min-w-0", issue && "border-cms-danger")} title={issue ? issue.message : sample}>
                        <span className={cn("truncate", !sample && "text-cms-subtle")}>{sample || "Empty"}</span>
                      </span>
                      <Select
                        ariaLabel={`Field for the ${name} column`}
                        disabled={isImporting}
                        onValueChange={(next) => setMapping((previous) => mapColumn(previous, column, next || null))}
                        options={[
                          { label: "Don’t import", value: "", icon: <ProhibitIcon aria-hidden="true" className="shrink-0 text-cms-subtle" size={13} /> },
                          ...fields.map((field) => {
                            const from = columnOf(field.key);
                            return {
                              label: field.label,
                              value: field.key,
                              trailing: from && from !== name ? <span className="shrink-0 truncate text-ui text-cms-subtle">from {from}</span> : undefined
                            };
                          })
                        ]}
                        value={fieldKey ?? ""}
                      />
                    </span>
                  </li>
                );
              })}
            </ul>
          </ScrollArea>
        </section>

        <section aria-labelledby={`${id}-row`} className="flex min-h-0 flex-col">
          <Bar
            end={
              <div className="flex items-center gap-3">
                <span className="tabular-nums text-cms-subtle">CSV row {rowNumber}</span>
                <Toggle checked={isSkipped} disabled={isImporting} label="Skip this row" onChange={setSkip} />
              </div>
            }
            render={<header />}
            start={<h2 className="m-0 text-ui font-semibold" id={`${id}-row`}>Row preview</h2>}
          />
          <ScrollArea className="flex min-h-0 flex-1 flex-col" viewportClassName="min-h-0 flex-1">
            <dl className={cn("m-0", isSkipped && "opacity-50")}>
              {fields.map((field) => {
                const mapped = mappedKeys.has(field.key);
                const raw = source.id === "form-submissions" && field.key === "consent" && shownRow?.[field.key] === null
                  ? "Unconfirmed" : displayValue(shownRow?.[field.key]);
                const display = fieldCopy?.[field.key]?.display;
                const issue = rowIssues.find((item) => item.field === field.label);
                // Show the failing CSV value exactly. Currency formatting can hide a fractional cent.
                const invalidPrice = field.type === "number" && field.commerce === "selling-price" && typeof shownRow?.[field.key] === "string";
                const value = transfer && field.type === "reference" && !issue
                  ? transferLabel(field, raw, referenceIndexes?.get(field.key))
                  : display && raw && !invalidPrice ? display(raw) : issue ? raw : importedText(field, raw);
                const isMatchField = match?.field === field.key;
                const matchedRecord = isMatchField ? matchedRecords?.[current] : undefined;
                // A value a create-references field will add as a new target ("New category").
                const isNewReference = Boolean(mapped && raw && createReferences?.includes(field.key) && referenceIndexes?.get(field.key) && !referenceIndexes.get(field.key)?.has(raw));
                const typeText = isMatchField && mapped
                  ? matchedRecord ? `Matches ${match.normalize(matchedRecord.values[field.key])}` : "Matches nothing"
                  : `${fieldCopy?.[field.key]?.type ?? typeLabel(field)}${mapped && !backup ? ` · from ${columnOf(field.key)}` : ""}`;
                return (
                  <div className="grid gap-1 p-3" key={field.key}>
                    <dt className="flex flex-wrap items-baseline gap-x-1.5">
                      <span className="font-medium text-cms-text">{field.label}</span>
                      {field.required ? <span className="text-cms-danger" title={publishable ? "Required to publish" : "Required"}>*</span> : null}
                      <span className="text-cms-subtle">{typeText}</span>
                    </dt>
                    {field.helpText ? <dd className="m-0 text-cms-subtle">{field.helpText}</dd> : null}
                    <dd className={cn(inputVariants({ tone: "display" }), "m-0 h-control min-w-0", issue && "border-cms-danger")} title={mapped && value ? value : undefined}>
                      <RowValue mapped={mapped} value={value} />
                    </dd>
                    {issue ? <dd className="m-0 text-cms-danger">{issue.message}</dd> : null}
                    {isMatchField && mapped && !matchedRecord && !issue ? <dd className="m-0 text-cms-subtle">No {noun?.one ?? "record"} has this URL, so this row is skipped.</dd> : null}
                    {takenRows?.[current] === field.key && !issue ? <dd className="m-0 text-cms-subtle">Already used by {noun ? `a ${noun.one}` : "a record"}, so this row is skipped.</dd> : null}
                    {isNewReference && !issue ? <dd className="m-0 text-cms-subtle">New — created by the import.</dd> : null}
                  </div>
                );
              })}
              {fixedFields?.map((fixed) => (
                <div className="grid gap-1 p-3" key={fixed.label}>
                  <dt className="flex flex-wrap items-baseline gap-x-1.5">
                    <span className="font-medium text-cms-text">{fixed.label}</span>
                    <span className="text-cms-subtle">{fixed.type}</span>
                  </dt>
                  {fixed.help ? <dd className="m-0 text-cms-subtle">{fixed.help}</dd> : null}
                  <dd className={cn(inputVariants({ tone: "display" }), "m-0 h-control min-w-0")}>
                    <span className="truncate text-cms-text">{fixed.value}</span>
                  </dd>
                </div>
              ))}
            </dl>
          </ScrollArea>
        </section>
      </div>
    </section>
  );
}

function RowValue({ mapped, value }: { mapped: boolean; value: string }): ReactNode {
  if (!mapped) return <span className="text-cms-subtle">Not imported</span>;
  if (!value) return <span className="text-cms-subtle">Empty</span>;
  return <span className="truncate text-cms-text">{value}</span>;
}

/** One answer in the header-row question: a native radio, styled as a dot. */
function RadioOption({ checked, label, name, onSelect }: { checked: boolean; label: string; name: string; onSelect: () => void }) {
  return (
    <label className="cursor-default">
      <input checked={checked} className="peer sr-only" name={name} onChange={onSelect} type="radio" />
      <span className="flex items-center gap-2 rounded-cms-sm px-1.5 py-1.5 text-cms-text hover:bg-cms-raised peer-focus-visible:outline-2 peer-focus-visible:-outline-offset-2 peer-focus-visible:outline-solid peer-focus-visible:outline-cms-accent">
        <span aria-hidden="true" className={cn("size-3.5 shrink-0 rounded-full border bg-cms-surface", checked ? "border-4 border-cms-accent" : "border-cms-track")} />
        {label}
      </span>
    </label>
  );
}
