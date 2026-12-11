import { useRef, useState, type ReactNode } from "react";
import { Field } from "@base-ui/react/field";
import { Popover } from "@base-ui/react/popover";
import { NumberField } from "@base-ui/react/number-field";
import { ChevronsUpDown, ExternalLink, File as FileIcon, Film, ImageIcon, Link2, Loader2, Lock } from "lucide-react";
import { cn } from "../../lib/class-names";
import {
  isReadOnlyField,
  parseFileValue,
  parseImageGallery,
  parseImageValue,
  parseLinkValue,
  parseVideoValue,
  type CmsField,
  type CmsRecordValue,
  type ImageField,
  type ImageValue,
  type LinkField,
  type SelectField
} from "../../cms/types";
import { formatDateTime } from "../../lib/format";
import { Checkbox, ListFieldCell, PopoverPopup, Select, useToast } from "../atoms";
import { fileNameFromImage, fileNameFromMedia, matchesAccept } from "../atoms/file-utils";
import { ImageMenuPopup } from "../atoms/image-menu";
import { focusRing } from "../atoms/styles";
import { useReferenceLabel } from "../../hooks/use-reference-labels";
import { cellKind } from "./list-field-model";

function isEmpty(value: CmsRecordValue | undefined): boolean {
  return value === "" || value === null || value === undefined;
}

const empty = "text-cms-subtle";
const thumb = "size-6.5 shrink-0 overflow-hidden rounded-cms-sm border border-cms-line object-cover";
const placeholderTile = "grid size-6.5 shrink-0 place-items-center rounded-cms-sm border border-dashed border-cms-line-strong text-cms-subtle";
const iconTile = "grid size-6.5 shrink-0 place-items-center rounded-cms-sm bg-cms-raised text-cms-muted";

function plainText(value: string): string {
  // One line of a long text: rich text is stored as Markdown, so drop its syntax.
  return value.replace(/[#>*_`~]|\[|\]\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
}

function linkLabel(raw: CmsRecordValue, field: LinkField): string {
  const link = parseLinkValue(raw);
  if (!link) return String(raw ?? "");
  if (link.type === "page") return field.pages?.find((page) => page.id === link.destinationId || page.href === link.href)?.label ?? link.href;
  if (link.type === "file") return link.fileName ?? link.href;
  return link.href.replace(/^(https?:\/\/(www\.)?|mailto:|tel:)/i, "").replace(/\/$/, "");
}

function ReferenceValue({ field, value }: { field: CmsField; value: string }) {
  const collectionId = field.type === "reference" ? field.collectionId : field.type === "text" ? field.reference?.collectionId : undefined;
  const resolved = useReferenceLabel(collectionId, field.type === "text" ? field.reference?.valueField ?? "$id" : "$id", value);
  // A failed or unfinished load shows the stored value; only a loaded list without it says unavailable.
  const label = resolved.kind === "label" ? resolved.label : resolved.kind === "missing" ? `${value} (unavailable)` : value;
  return (
    <>
      <Link2 aria-hidden="true" className="shrink-0 text-cms-connection" size={13} />
      <span className="truncate">{label}</span>
    </>
  );
}

/** What a cell shows for a value it doesn't edit in place (Figma ListField / Value). */
export function CellValue({ field, readOnly, value }: { field: CmsField; readOnly?: boolean; value: CmsRecordValue | undefined }) {
  const tone = readOnly ? "text-cms-muted" : undefined;
  const format = (field as { format?: string }).format;
  if (field.type === "boolean") return <span className={tone}>{value ? "Yes" : "No"}</span>;

  if (field.type === "image") {
    const image = parseImageValue(value);
    if (image) return <img alt="" className={thumb} src={image.src} />;
    return <><span className={placeholderTile}><ImageIcon aria-hidden="true" size={12} /></span><span className={empty}>Add image</span></>;
  }
  if (field.type === "image-gallery") {
    const images = parseImageGallery(value);
    if (!images.length) return <><span className={placeholderTile}><ImageIcon aria-hidden="true" size={12} /></span><span className={empty}>Add images</span></>;
    return (
      <>
        <span className="flex shrink-0">{images.slice(0, 3).map((image, index) => <img alt="" className={cn(thumb, index > 0 && "-ml-1.5")} key={`${image.src}#${index}`} src={image.src} />)}</span>
        {images.length > 3 ? <span className="text-cms-muted">+{images.length - 3}</span> : null}
      </>
    );
  }
  if (field.type === "video" || field.type === "file" || field.type === "asset") {
    const media = field.type === "video" ? parseVideoValue(value) : field.type === "file" ? parseFileValue(value) : isEmpty(value) ? null : { src: String(value) };
    const Icon = field.type === "video" ? Film : FileIcon;
    if (!media) return <><span className={placeholderTile}><Icon aria-hidden="true" size={12} /></span><span className={empty}>{field.type === "video" ? "Add video" : "Add file"}</span></>;
    return <><span className={iconTile}><Icon aria-hidden="true" size={12} /></span><span className={cn("truncate", tone)}>{fileNameFromMedia(media)}</span></>;
  }

  if (isReadOnlyField(field) && isEmpty(value)) return <span className={empty}>—</span>;
  if (field.type === "reference" || (field.type === "text" && field.reference)) {
    if (isEmpty(value)) return <><span className={cn("flex-1", empty)}>Choose…</span><ChevronsUpDown aria-hidden="true" className="shrink-0 text-cms-subtle" size={13} /></>;
    return <ReferenceValue field={field} value={String(value)} />;
  }
  if (field.type === "link") {
    return (
      <>
        <ExternalLink aria-hidden="true" className="shrink-0 text-cms-muted" size={12} />
        {isEmpty(value) ? <span className={empty}>Add link</span> : <span className={cn("truncate", tone)}>{linkLabel(value ?? "", field)}</span>}
      </>
    );
  }
  if (field.type === "datetime") return isEmpty(value) ? <span className={empty}>Pick a date</span> : <span className={cn("truncate", tone)}>{formatDateTime(String(value))}</span>;
  if (field.type === "select") {
    const option = (field as SelectField).options.find((item) => item.value === String(value ?? ""));
    return isEmpty(value) ? <span className={empty}>Choose…</span> : <span className={cn("truncate", tone)}>{option?.label ?? String(value)}</span>;
  }
  if (format === "tags") {
    const tags = String(value ?? "").split(",").map((tag) => tag.trim()).filter(Boolean);
    if (!tags.length) return <span className={empty}>Empty</span>;
    return (
      <>
        <span className="truncate rounded-cms-sm bg-cms-raised px-2 py-0.5 text-ui text-cms-text">{tags[0]}</span>
        {tags.length > 1 ? <span className="text-cms-muted">+{tags.length - 1}</span> : null}
      </>
    );
  }
  if (isEmpty(value)) return <span className={empty}>Empty</span>;
  const text = String(value);
  return <span className={cn("truncate", tone)}>{format === "rich-text" ? plainText(text) : text.split("\n")[0]}</span>;
}

/** Same look as a cell's text, so a button cell reads like its neighbours. */
const cellButton = cn("flex h-full w-full min-w-0 items-center gap-1.5 rounded-cms px-2 text-left text-field text-cms-text hover:bg-cms-raised data-popup-open:bg-cms-raised disabled:cursor-not-allowed", focusRing);
const inlineInput = "h-full w-full min-w-0 truncate bg-transparent px-2 text-field text-cms-text outline-none placeholder:text-cms-subtle";

type ListCellProps = {
  field: CmsField;
  value: CmsRecordValue | undefined;
  /** Names the cell's control: "Quote, row 1". */
  label: string;
  readOnly: boolean;
  invalid?: string;
  /** This cell's upload is in flight. */
  uploading?: boolean;
  onChange: (next: CmsRecordValue) => void;
  /** The full control for this value, shown in the cell's popover. */
  renderEditor: () => ReactNode;
  /** Image cells: upload a replacement (or the first image). */
  onImageFile?: (file: File) => void;
  /**
   * The cell is about to swap its control (an image deleted, replaced or
   * uploading): put focus back on the cell once it settles.
   */
  onKeepFocus?: () => void;
};

/**
 * Base UI controls join the nearest field. The list's own FormField would
 * give every cell its label, id and invalid state, so each cell is a field
 * of its own, named by its `aria-label`.
 */
function CellField({ children, invalid }: { children: ReactNode; invalid?: string }) {
  return <Field.Root className="contents" invalid={Boolean(invalid)}>{children}</Field.Root>;
}

/** One child field of a list row, by type (Figma ListField / Value). */
export function ListCell({ field, invalid, label, onChange, onImageFile, onKeepFocus, readOnly, renderEditor, uploading, value }: ListCellProps) {
  const kind = cellKind(field);

  if (uploading) {
    return (
      <ListFieldCell>
        <Loader2 aria-hidden="true" className="shrink-0 animate-spin text-cms-muted" size={13} />
        <span className="truncate text-cms-muted" role="status">Uploading…</span>
      </ListFieldCell>
    );
  }

  if (kind === "display") {
    return (
      <ListFieldCell>
        <span className="flex min-w-0 flex-1 items-center gap-1.5"><CellValue field={field} readOnly value={value} /></span>
        <Lock aria-label="Set by the site" className="shrink-0 text-cms-subtle" size={12} />
      </ListFieldCell>
    );
  }

  if (kind === "boolean") {
    return (
      <ListFieldCell>
        {readOnly ? <CellValue field={field} readOnly value={value} /> : <CellField invalid={invalid}><Checkbox ariaLabel={label} checked={Boolean(value)} onChange={(checked) => onChange(checked)} /></CellField>}
      </ListFieldCell>
    );
  }

  // Read-only values that don't fit a cell still open, read-only, in the popover.
  if (readOnly && (kind !== "popover" || isEmpty(value)) && kind !== "image") {
    return <ListFieldCell><CellValue field={field} readOnly value={value} /></ListFieldCell>;
  }

  if (kind === "text") {
    return (
      <ListFieldCell editable flush invalid={invalid}>
        <input aria-invalid={invalid ? true : undefined} aria-label={label} className={inlineInput} onChange={(event) => onChange(event.target.value)} placeholder="Empty" size={1} value={String(value ?? "")} />
      </ListFieldCell>
    );
  }

  if (kind === "number") return <NumberCell invalid={invalid} label={label} onChange={onChange} value={value} />;

  if (kind === "select") {
    const options = (field as SelectField).options;
    return (
      <ListFieldCell editable flush invalid={invalid}>
        <CellField invalid={invalid}>
          <Select
            ariaLabel={label}
            bare
            className="h-full px-2"
            onValueChange={(next) => onChange(next)}
            options={[{ label: "Choose…", placeholder: true, value: "" }, ...options]}
            value={String(value ?? "")}
          />
        </CellField>
      </ListFieldCell>
    );
  }

  if (kind === "image") return <ImageCell field={field as ImageField} invalid={invalid} label={label} onChange={onChange} onFile={onImageFile} onKeepFocus={onKeepFocus} readOnly={readOnly} value={value} />;

  return (
    <ListFieldCell flush invalid={invalid}>
      <Popover.Root>
        <Popover.Trigger className={cellButton}>
          {/* Named by the cell and its visible value: "Context, row 2: Up from 1,200". */}
          <span className="sr-only">{label}: </span>
          <CellValue field={field} readOnly={readOnly} value={value} />
        </Popover.Trigger>
        <PopoverPopup align="start" aria-label={label} className="w-90">
          <div className="grid p-3">{renderEditor()}</div>
        </PopoverPopup>
      </Popover.Root>
    </ListFieldCell>
  );
}

function NumberCell({ invalid, label, onChange, value }: { invalid?: string; label: string; onChange: (next: CmsRecordValue) => void; value: CmsRecordValue | undefined }) {
  const parsed = isEmpty(value) ? null : Number(value);
  return (
    <ListFieldCell editable flush invalid={invalid}>
      <CellField invalid={invalid}>
        <NumberField.Root
          className="h-full min-w-0 flex-1"
          format={{ useGrouping: false, maximumFractionDigits: 20 }}
          onValueChange={(next) => onChange(next ?? "")}
          value={parsed === null || Number.isNaN(parsed) ? null : parsed}
        >
          <NumberField.Input aria-invalid={invalid ? true : undefined} aria-label={label} className={cn(inlineInput, "tabular-nums")} placeholder="Empty" size={1} />
        </NumberField.Root>
      </CellField>
    </ListFieldCell>
  );
}

function ImageCell({ field, invalid, label, onChange, onFile, onKeepFocus, readOnly, value }: { field: ImageField; invalid?: string; label: string; onChange: (next: CmsRecordValue) => void; onFile?: (file: File) => void; onKeepFocus?: () => void; readOnly: boolean; value: CmsRecordValue | undefined }) {
  const image = parseImageValue(value);
  const inputRef = useRef<HTMLInputElement>(null);
  const [inputId] = useState(() => `list-image-${crypto.randomUUID()}`);
  const toast = useToast();
  // A cell has no room for the inline note, so a refused file is a toast.
  const reject = () => toast.push({ tone: "error", title: "That file type isn’t accepted here." });
  const input = (
    <input
      accept={field.accept}
      aria-label={`Upload ${label}`}
      className="sr-only"
      id={inputId}
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        if (!matchesAccept(file, field.accept)) return reject();
        onKeepFocus?.();
        onFile?.(file);
      }}
      ref={inputRef}
      tabIndex={-1}
      type="file"
    />
  );

  if (!image) {
    if (readOnly) return <ListFieldCell><span className={empty}>—</span></ListFieldCell>;
    return (
      <ListFieldCell flush invalid={invalid}>
        <button aria-label={`Add image: ${label}`} className={cellButton} onClick={() => inputRef.current?.click()} type="button">
          <CellValue field={field} value={value} />
        </button>
        {input}
      </ListFieldCell>
    );
  }

  const fileName = fileNameFromImage(image);
  const update = (next: ImageValue) => onChange(JSON.stringify(next));
  return (
    <ListFieldCell flush invalid={invalid}>
      <Popover.Root>
        <Popover.Trigger aria-label={`${label}: ${fileName}`} className={cn(cellButton, "w-auto")}>
          <img alt="" className={thumb} src={image.src} />
        </Popover.Trigger>
        <ImageMenuPopup
          accept={field.accept}
          image={image}
          isUploading={false}
          object={label}
          onAltChange={readOnly ? undefined : (alt) => update({ ...image, alt })}
          onDelete={readOnly ? undefined : () => { onKeepFocus?.(); onChange(""); }}
          onRejected={reject}
          onReplace={readOnly ? undefined : (file) => { onKeepFocus?.(); onFile?.(file); }}
          readOnly={readOnly}
          replaceInputId={`${inputId}-replace`}
        />
      </Popover.Root>
    </ListFieldCell>
  );
}
