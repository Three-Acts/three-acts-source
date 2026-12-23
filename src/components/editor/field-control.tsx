import { type ComponentProps, type ReactNode } from "react";
import { ArrowSquareOutIcon, CalculatorIcon, ClockIcon, LockIcon, WarningIcon } from "@phosphor-icons/react";
import type { ReferenceUse } from "@three-acts/authoring/cms";
import { cn } from "../../lib/class-names";
import type {
  AssetField,
  CmsField,
  CmsRecordValue,
  FileField,
  ImageField,
  ImageGalleryField,
  LinkField,
  SelectField,
  SlugField,
  VideoField
} from "../../cms/types";
import { isComputedField, isReadOnlyField, moveImageItem, parseImageGallery, parseImageValue, serializeImageGallery, serializeImageValue, validateFieldValue } from "../../cms/types";
import { FormField, Input, inputVariants, ReadOnlyHint, Select, Textarea } from "../atoms";
import { choosePrompt } from "../atoms/file-utils";
import { AssetControl, FileControl, ImageControl, ImageGalleryControl, NumberInput, TagInput, Toggle, VideoControl } from "../atoms/editor";
import { formatDateTime, fromDateTimeLocal, toDateTimeLocal } from "../../lib/format";
import { formatCellMoney } from "../../lib/table-values";
import { LinkControl } from "../atoms/link-control";
import { useClientSiteOrigin, useCmsBackend, useOptionalCmsBackend } from "../../cms/backend-context";
import { mediaFileLoader, type ReusableMediaField } from "../../lib/media-files";
import { LibraryPicker } from "./library-picker";
import { RichTextSkeleton } from "../rich-text/rich-text-skeleton";
import { ReferenceControl } from "./reference-control";
import { StructuredControl } from "./structured-control";
import { MultiReferenceControl } from "./multi-reference-control";
import { Button } from "../atoms";
import { SlugRedirect } from "./slug-redirect";
import { cleanSlug, slugProblem } from "../../workspace/slug";
import { LazyArea, retryLazy } from "../atoms/lazy-area";

const READ_ONLY_FIELD_HINT = "Set by the site";

/** The site URL a slug is published under, e.g. "threeacts.dev/examples/". */
function slugUrlPrefix(field: SlugField, siteOrigin: string | undefined) {
  // Older schemas supply a URL prefix even for a retired redirect path.
  if (field.key === "sourcePath") return undefined;
  return field.urlPrefix && siteOrigin !== undefined
    ? `${siteOrigin}${field.urlPrefix.replace(/^(?:https?:\/\/)?[^/]+/i, "") || "/"}`
    : field.urlPrefix;
}

/** The page URL under a slug (Figma SlugPreview), editable or read-only. */
function SlugPreview({ prefix, slug }: { prefix: string; slug: string }) {
  return (
    <div className="flex min-h-6 items-center gap-1.5 overflow-hidden rounded-cms bg-cms-surface px-2 font-mono text-ui text-cms-subtle">
      <ArrowSquareOutIcon size={12} aria-hidden="true" />
      {/* Prefix and slug are one URL, so they must not be split by a gap. */}
      <span className="truncate">
        {prefix}
        <span className="text-cms-muted">{slug}</span>
      </span>
    </div>
  );
}
const CodeEditor = retryLazy(() => import("../atoms/code-editor").then((module) => ({ default: module.CodeEditor })));
// TipTap is its own chunk: only records with a rich-text field load it.
const RichTextEditor = retryLazy(() => import("../rich-text/rich-text-editor"));

/** The link control with the Media Library's files for its File picker. */
function LinkFieldControl(props: Omit<ComponentProps<typeof LinkControl>, "loadFiles">) {
  const { data } = useCmsBackend();
  const loadFiles = mediaFileLoader(data);
  return <LinkControl {...props} loadFiles={loadFiles} />;
}

export type FieldControlProps = {
  collectionId?: string;
  schemaPath?: string;
  field: CmsField;
  /** What the visible label shows in place of the field's plain name (a CMS item's `FieldLabel`). It must keep that name as its text. */
  label?: ReactNode;
  /** The collection's fields, used to name the source of a computed field. Optional. */
  fields?: readonly CmsField[];
  onAssetUpload: (field: AssetField | ImageField | VideoField | FileField | LinkField, file: File) => void;
  onGalleryUpload: (field: ImageGalleryField, files: File[]) => void;
  onGalleryItemUpload: (field: ImageGalleryField, index: number, file: File) => void;
  /** Lists and groups upload for themselves; this keeps the record session informed. */
  onTrackUpload?: (fieldKey: string, fileLabel: string, work: () => Promise<boolean>) => Promise<void>;
  onUpdateValue: (fieldKey: string, value: CmsRecordValue) => void;
  /** Render the value as a plain display instead of an editable control. */
  readOnly?: boolean;
  /** This field's working value. */
  value: CmsRecordValue;
  /** This field's value in the live snapshot; omitted when the record has no live version. */
  liveValue?: CmsRecordValue;
  inventoryHelp?: string;
  /** The record's id: control ids and legacy synthetic record ID displays. */
  recordId: string;
  uploadingField: string | null;
  /** A message for this field from outside the control (e.g. the API refused to queue the record). */
  error?: string;
  /** Slug fields: the value is still generated from the title (record never live, slug not edited by hand). */
  slugFromTitle?: boolean;
  slugSaved?: boolean;
  linkedRedirect?: boolean;
  /** Slug fields: records in other collections pointing at the saved slug — it can't change while they do. */
  references?: readonly ReferenceUse[];
  /** Only shows what the control looks like, such as in a preview of a new collection: no way to pick from Assets. */
  sample?: boolean;
  /** Set for a read-only amount of money, so it is written as one. */
  currency?: CmsRecordValue;
};

function readOnlyDisplay(field: CmsField, value: CmsRecordValue): string {
  if (field.type === "boolean") {
    return value ? "Yes" : "No";
  }

  if (field.type === "datetime") {
    return value ? formatDateTime(String(value)) : "—";
  }

  if (field.type === "number") {
    if (value === "" || value === null || value === undefined) {
      return "—";
    }
    const parsed = Number(value);
    return Number.isNaN(parsed) ? String(value) : parsed.toLocaleString();
  }

  if (field.type === "select") {
    const selectField = field as SelectField;
    const match = selectField.options.find((option) => option.value === String(value ?? ""));
    return match?.label ?? (String(value ?? "") || "—");
  }

  return String(value ?? "") || "—";
}

type FieldFormat = "json" | "json-ld" | "rich-text" | "tags";

/** Registry height hint for textarea and rich-text fields (see `PrimitiveField.size`). */
function fieldSize(field: CmsField): "compact" | "long" {
  return (field as { size?: "compact" | "long" }).size ?? "compact";
}

/** `text`/`textarea` fields are the only ones carrying `format`; every other field type has none. */
function fieldFormat(field: CmsField): FieldFormat | undefined {
  return (field as { format?: FieldFormat }).format;
}

/** "Calculated from Body when saved" for a computed field; "Set by the site" for every other read-only field. */
function readOnlyHint(field: CmsField, fields: readonly CmsField[] | undefined): string {
  if (!isComputedField(field) || !("computed" in field) || !field.computed) {
    return READ_ONLY_FIELD_HINT;
  }
  const source = field.computed.from;
  const label = fields?.find((candidate) => candidate.key === source)?.label ?? source.charAt(0).toUpperCase() + source.slice(1);
  return `Calculated from ${label} when saved`;
}

function isCodeFormat(field: CmsField): boolean {
  const format = fieldFormat(field);
  return format === "json" || format === "json-ld";
}

/** Pretty-prints a stored JSON string for read-only display; falls back to the raw text when it doesn't parse. */
function formatJsonDisplay(value: CmsRecordValue): string {
  const text = value === null || value === undefined ? "" : String(value);

  if (!text.trim()) {
    return "";
  }

  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

function toNumberValue(value: CmsRecordValue): number | null {
  if (value === "" || value === null || value === undefined) {
    return null;
  }

  const parsed = Number(value);
  return Number.isNaN(parsed) ? null : parsed;
}

export function FieldControl(props: FieldControlProps) {
  const { error, field, fields, liveValue, onAssetUpload, onGalleryUpload, onGalleryItemUpload, onUpdateValue, readOnly, recordId, references, slugFromTitle, uploadingField, value: storedValue } = props;
  const value = storedValue ?? "";
  const label = props.label ?? field.label;
  const siteOrigin = useClientSiteOrigin();
  const data = useOptionalCmsBackend()?.data;
  // Non-Base UI controls (uploads and CodeMirror) need explicit associations.
  const uploadId = `${recordId}-${field.key}`;
  // A field can be read-only either because the whole collection is
  // (`readOnly`, e.g. form submissions) or because this specific field is
  // (`isReadOnlyField`, e.g. an order's total — editors may still change its
  // status even though the money fields are set by checkout).
  const fieldReadOnly = props.linkedRedirect || readOnly || isReadOnlyField(field);

  if (field.type === "reference" && field.cardinality === "multiple") return <MultiReferenceControl error={error} field={field} label={label} onChange={next => onUpdateValue(field.key, next)} readOnly={fieldReadOnly} value={String(value)} />;
  if (field.cardinality === "multiple" || field.type === "object") return <StructuredControl {...props} readOnly={fieldReadOnly} />;
  if (field.type === "reference") return <ReferenceControl error={error} field={field} label={label} value={String(value)} onChange={next => onUpdateValue(field.key, next)} readOnly={fieldReadOnly} />;

  if (field.type === "link") {
    return <LinkFieldControl error={error} field={field} inputId={uploadId} isUploading={uploadingField === field.key} label={label} onChange={(next) => onUpdateValue(field.key, next)} onFile={(file) => onAssetUpload(field, file)} readOnly={fieldReadOnly} value={String(value)} />;
  }

  function libraryPicker(mediaField: ReusableMediaField, index?: number, beforePick?: () => void) {
    if (fieldReadOnly || props.sample || props.collectionId === "media-library") return null;
    return (
      <LibraryPicker
        disabled={uploadingField === mediaField.key}
        field={mediaField}
        index={index}
        label={index === undefined ? mediaField.label : `${mediaField.label}, image ${index + 1}`}
        onChange={next => {
          if (next === value) return;
          beforePick?.();
          onUpdateValue(mediaField.key, next);
        }}
        value={String(value)}
      />
    );
  }

  if (field.type === "image" || field.type === "image-gallery") {
    // Image controls render their own read-only state (card with alt text, no
    // inputs), so they branch before the generic read-only display — a JSON
    // string would be meaningless there.
    const isGallery = field.type === "image-gallery";
    const galleryField = field as ImageGalleryField;
    const imageField = field as ImageField;

    return (
      <FormField
        error={error}
        description={field.helpText}
        label={label}
        required={fieldReadOnly ? undefined : field.required}
      >
        {isGallery ? (
          <ImageGalleryControl
            field={galleryField}
            inputIdBase={uploadId}
            libraryPicker={(index, beforePick) => libraryPicker(galleryField, index, beforePick)}
            isUploading={uploadingField === field.key}
            onAddFiles={(files) => onGalleryUpload(galleryField, files)}
            onAltChange={(index, alt) => {
              const items = parseImageGallery(storedValue);
              if (items[index]) {
                const next = [...items];
                next[index] = { ...next[index], alt };
                onUpdateValue(field.key, serializeImageGallery(next));
              }
            }}
            onRemoveItem={(index) => {
              const items = parseImageGallery(storedValue);
              onUpdateValue(field.key, serializeImageGallery(items.filter((_, itemIndex) => itemIndex !== index)));
            }}
            onReorder={(fromIndex, toIndex) =>
              onUpdateValue(field.key, serializeImageGallery(moveImageItem(parseImageGallery(storedValue), fromIndex, toIndex)))
            }
            onReplaceItem={(index, file) => onGalleryItemUpload(galleryField, index, file)}
            readOnly={fieldReadOnly}
            value={String(value ?? "")}
          />
        ) : (
          <ImageControl
            field={imageField}
            inputId={uploadId}
            isUploading={uploadingField === field.key}
            onAltChange={(alt) => {
              const current = parseImageValue(storedValue);
              onUpdateValue(field.key, current ? serializeImageValue({ ...current, alt }) : "");
            }}
            onClear={() => onUpdateValue(field.key, "")}
            onFile={(file) => onAssetUpload(imageField, file)}
            readOnly={fieldReadOnly}
            value={String(value ?? "")}
          />
        )}
        {!isGallery && libraryPicker(field)}
      </FormField>
    );
  }

  if (field.type === "video" || field.type === "file") {
    // Video/file controls render their own read-only state (icon tile with
    // an open link, no inputs), so they branch before the generic read-only
    // display — a JSON string would be meaningless there.
    const isVideo = field.type === "video";
    const videoField = field as VideoField;
    const fileField = field as FileField;

    return (
      <FormField
        error={error}
        description={field.helpText}
        label={label}
        required={fieldReadOnly ? undefined : field.required}
      >
        {isVideo ? (
          <VideoControl
            field={videoField}
            inputId={uploadId}
            isUploading={uploadingField === field.key}
            onClear={() => onUpdateValue(field.key, "")}
            onFile={(file) => onAssetUpload(videoField, file)}
            readOnly={fieldReadOnly}
            value={String(value ?? "")}
          />
        ) : (
          <FileControl
            field={fileField}
            inputId={uploadId}
            isUploading={uploadingField === field.key}
            onClear={() => onUpdateValue(field.key, "")}
            onFile={(file) => onAssetUpload(fileField, file)}
            readOnly={fieldReadOnly}
            value={String(value ?? "")}
          />
        )}
        {libraryPicker(field)}
      </FormField>
    );
  }

  if (field.type === "asset") {
    return (
      <FormField error={error} description={field.helpText} label={label} required={fieldReadOnly ? undefined : field.required}>
        <AssetControl
          accept={field.accept}
          inputId={uploadId}
          isUploading={uploadingField === field.key}
          label={field.label}
          loadFiles={data ? mediaFileLoader(data) : undefined}
          onClear={() => onUpdateValue(field.key, "")}
          onFile={(file) => onAssetUpload(field, file)}
          readOnly={fieldReadOnly}
          value={String(value)}
        />
        {libraryPicker(field)}
      </FormField>
    );
  }

  if (isCodeFormat(field)) {
    const labelId = `${uploadId}-label`;
    const descriptionId = `${uploadId}-description`;
    return (
      <FormField
        error={error}
        description={field.helpText}
        descriptionId={descriptionId}
        htmlFor={uploadId}
        label={label}
        labelId={labelId}
        required={fieldReadOnly ? undefined : field.required}
      >
        <div className="relative">
        {fieldReadOnly ? <ReadOnlyHint className="absolute right-2.5 top-2.5 z-10" hint={readOnlyHint(field, fields)} icon={LockIcon} /> : null}
        <LazyArea keepsDraft fallback={<div className="grid min-h-24.5 place-items-center rounded-cms border border-cms-line-strong text-ui text-cms-muted" role="status">Loading code editor…</div>}>
          <CodeEditor
            describedBy={field.helpText ? descriptionId : undefined}
            id={uploadId}
            key={uploadId}
            labelledBy={labelId}
            onChange={(next) => onUpdateValue(field.key, next)}
            readOnly={fieldReadOnly}
            required={field.required}
            value={fieldReadOnly ? formatJsonDisplay(value) : String(value)}
          />
        </LazyArea>
        </div>
      </FormField>
    );
  }

  if (fieldFormat(field) === "rich-text") {
    const labelId = `${uploadId}-label`;
    const descriptionId = `${uploadId}-description`;
    const compact = fieldSize(field) !== "long";
    return (
      <FormField error={error} description={field.helpText} descriptionId={descriptionId} errorId={`${uploadId}-error`} label={label} labelId={labelId} required={fieldReadOnly ? undefined : field.required}>
        <LazyArea keepsDraft fallback={<RichTextSkeleton compact={compact} readOnly={fieldReadOnly} />}>
          <RichTextEditor
            compact={compact}
            describedBy={field.helpText ? descriptionId : undefined}
            errorId={error ? `${uploadId}-error` : undefined}
            id={uploadId}
            key={uploadId}
            labelledBy={labelId}
            onChange={(next) => onUpdateValue(field.key, next)}
            readOnly={fieldReadOnly}
            required={field.required}
            value={String(value ?? "")}
          />
        </LazyArea>
      </FormField>
    );
  }

  if (fieldFormat(field) === "tags") {
    return (
      <FormField error={error} description={field.helpText} label={label} required={fieldReadOnly ? undefined : field.required}>
        <TagInput onChange={(next) => onUpdateValue(field.key, next)} readOnly={fieldReadOnly} required={field.required} value={String(value ?? "")} />
      </FormField>
    );
  }

  // A text field holding a record's slug is a reference too: purple, read-only or not.
  if (field.type === "text" && field.reference) {
    return <ReferenceControl error={error} field={{ ...field, reference: field.reference }} label={label} onChange={(next) => onUpdateValue(field.key, next)} readOnly={fieldReadOnly} value={String(value)} />;
  }

  if (fieldReadOnly) {
    // A required marker is meaningless when nothing can be edited.
    // Older schemas use empty synthetic ID fields to display the record ID.
    // A stored UUID column points elsewhere and must show its own value.
    const isSyntheticRecordId =
      field.type === "readonly" && /id/i.test(field.key) && (field.key === "id" || field.storageType !== "uuid");
    const shown = value || (isSyntheticRecordId ? recordId : "");
    const hint = props.linkedRedirect ? "Managed by the linked item’s slug" : readOnlyHint(field, fields);
    const computed = isComputedField(field);
    const HintIcon = computed ? CalculatorIcon : LockIcon;
    const slugPrefix = field.type === "slug" && shown ? slugUrlPrefix(field as SlugField, siteOrigin) : undefined;

    return (
      <FormField error={error} description={field.helpText} label={label}>
        <div className="relative">
          <div
            className={cn(
              inputVariants({ tone: "display" }),
              // Room for the trailing hint icon inside the control. Read-only
              // values are 28 like an input (Input State=Read-only); a
              // calculated one is 32 (ComputedNumber); text is a 76 textarea.
              "min-w-0 whitespace-pre-wrap wrap-anywhere pr-8",
              computed ? "min-h-control" : "min-h-control-sm",
              field.type === "textarea" && "min-h-19 items-start py-1.5",
              // Mono is for identifiers, not for every read-only value — a
              // `readonly` field can just as easily hold a person's name.
              shown === recordId && "font-mono tabular-nums"
            )}
          >
            {props.currency && shown !== "" ? formatCellMoney(shown, props.currency) : readOnlyDisplay(field, shown)}
          </div>
          {/* Inset in the control's trailing slot, centred on its first line. */}
          <ReadOnlyHint className={cn("absolute right-2.5", field.type === "textarea" ? "top-2.5" : "top-1/2 -translate-y-1/2")} hint={hint} icon={HintIcon} />
        </div>
        {slugPrefix ? <SlugPreview prefix={slugPrefix} slug={String(shown)} /> : null}
        {props.linkedRedirect && field.key === "targetUrl" && (
          <p className="m-0 text-ui text-cms-subtle">The linked item’s slug controls both paths. This redirect takes effect when the new slug is published. To choose different paths, delete this rule and add a manual redirect.</p>
        )}
      </FormField>
    );
  }

  if (field.type === "textarea") {
    return (
      <FormField error={error} description={field.helpText} label={label} required={field.required}>
        <Textarea
          className={cn("resize-y", fieldSize(field) === "long" ? "min-h-72" : "min-h-19")}
          onChange={(event) => onUpdateValue(field.key, event.target.value)}
          required={field.required}
          value={String(value)}
        />
      </FormField>
    );
  }

  if (field.type === "boolean") {
    return (
      <FormField error={error} description={field.helpText} label={label} required={field.required}>
        <Toggle checked={Boolean(value)} onChange={(checked) => onUpdateValue(field.key, checked)} />
      </FormField>
    );
  }

  if (field.type === "number") {
    let problem = error;
    if (field.commerce && !problem) {
      try {
        validateFieldValue(field, storedValue, false);
      } catch (reason) {
        problem = reason instanceof Error ? reason.message : "Check this number.";
      }
    }
    return (
      <FormField error={problem} description={props.inventoryHelp ?? field.helpText} label={label} required={field.required}>
        <NumberInput onValueChange={(next) => onUpdateValue(field.key, next)} required={field.required} value={toNumberValue(value)} />
      </FormField>
    );
  }

  if (field.type === "select") {
    const selectField = field as SelectField;

    return (
      <FormField error={error} description={field.helpText} label={label} required={field.required}>
        <Select
          onValueChange={(next) => onUpdateValue(field.key, next)}
          options={[{ label: choosePrompt(field.label), placeholder: true, value: "" }, ...selectField.options]}
          value={String(value)}
        />
      </FormField>
    );
  }

  if (field.type === "slug") {
    const slugField = field as SlugField;
    const urlPrefix = slugUrlPrefix(slugField, siteOrigin);
    const liveSlug = liveValue;
    const liveSlugChanged = typeof liveSlug === "string" && liveSlug !== "" && liveSlug !== String(value);
    const lockedByReferences = Boolean(references?.length);
    // Article aliases are stored with the working copy. Only offer a separate
    // linked rule for records without that built-in redirect control.
    const articleAliases = props.collectionId === "articles" && fields?.some(({ key }) => key === "previousSlugs");
    const helpId = `${uploadId}-help`;
    const referenceUsesId = `${uploadId}-reference-uses`;
    const slugLabel = lockedByReferences ? <>{label}<LockIcon aria-hidden="true" className="text-cms-subtle" size={12} /></> : label;

    // Only a page's own slug is one address segment; slug-typed paths (a redirect's source) keep their slashes.
    const locked = fieldReadOnly || lockedByReferences;
    const problem = field.key === "slug" && !locked ? slugProblem(String(value), liveValue) : null;
    const suggestion = problem ? cleanSlug(String(value)) : "";

    return (
      <FormField descriptionId={field.helpText ? helpId : undefined} error={error ?? problem ?? undefined} description={field.helpText} label={slugLabel} required={field.required}>
        <Input
          aria-describedby={[field.helpText ? helpId : null, lockedByReferences ? referenceUsesId : null].filter(Boolean).join(" ") || undefined}
          onChange={(event) => onUpdateValue(field.key, event.target.value)}
          readOnly={locked}
          required={field.required}
          value={String(value)}
        />
        {suggestion ? <Button className="max-w-full justify-self-start break-all" onClick={(event) => {
          // The button goes away with the problem: keep focus on the field.
          event.currentTarget.parentElement?.querySelector("input")?.focus();
          onUpdateValue(field.key, suggestion);
        }} variant="ghost">Use “{suggestion}”</Button> : null}
        {slugFromTitle && String(value) !== "" ? <p className="m-0 text-ui text-cms-subtle">Generated from the title — edit to override.</p> : null}
        {lockedByReferences ? <p className="m-0 text-ui text-cms-subtle" id={referenceUsesId}>This slug is in use. Manage its references in Relations below.</p> : null}
        {liveSlugChanged && !articleAliases && props.collectionId && field.key === "slug" && slugField.urlPrefix && !lockedByReferences ? (
          <SlugRedirect
            collectionId={props.collectionId}
            key={JSON.stringify([props.collectionId, recordId, liveSlug])}
            liveSlug={liveSlug}
            prefix={slugField.urlPrefix}
            recordId={recordId}
            saved={Boolean(props.slugSaved)}
            slug={String(value)}
          />
        ) : liveSlugChanged && !articleAliases ? (
          <div className="flex items-start gap-2 rounded-cms border border-cms-line-strong bg-cms-raised px-2.5 py-2 text-ui text-cms-text" role="status">
            <WarningIcon aria-hidden="true" className="mt-0.5 shrink-0 text-cms-draft" size={13} />
            <p className="m-0 min-w-0">
              This is live at <span className="break-all font-mono text-cms-muted">{urlPrefix ?? ""}{liveSlug}</span>. Existing links may break when the slug changes. Set up a redirect under Site → Redirects before rebuilding.
            </p>
          </div>
        ) : null}
        {urlPrefix ? <SlugPreview prefix={urlPrefix} slug={String(value)} /> : null}
      </FormField>
    );
  }

  if (field.type === "datetime") {
    return (
      <FormField description={field.helpText} error={error} label={label} required={field.required}>
        {/* A picker (32, DateTimeInput in the frames) with its clock. The browser's
            own picker button stays where the clock is, invisible, so a click there
            still opens it. */}
        <div className="relative">
          <Input
            className={cn("h-control pr-2 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0", !value && "text-cms-subtle")}
            onChange={(event) => onUpdateValue(field.key, fromDateTimeLocal(event.target.value))}
            required={field.required}
            type="datetime-local"
            value={toDateTimeLocal(String(value ?? ""))}
          />
          {/* Firefox keeps its own calendar button, so it shows that instead. */}
          <ClockIcon aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-cms-text supports-[-moz-appearance:none]:hidden" size={13} />
        </div>
      </FormField>
    );
  }

  return (
    <FormField description={field.helpText} error={error} label={label} required={field.required}>
      <Input onChange={(event) => onUpdateValue(field.key, event.target.value)} required={field.required} type="text" value={String(value)} />
    </FormField>
  );
}
