import { useCallback, useId, useRef, useState, type DragEvent, type ReactNode } from "react";
import { Menu } from "@base-ui/react/menu";
import { ArrowCounterClockwiseIcon, ArrowSquareOutIcon, CaretDownIcon, CaretUpDownIcon, CheckIcon, EnvelopeIcon, FileIcon, FileTextIcon, HashIcon, LinkSimpleIcon, PhoneIcon, SpinnerGapIcon, StackIcon, UploadIcon, XIcon, type Icon as PhosphorIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import type { LinkField, LinkType, LinkValue } from "../../cms/types";
import { normalizeLinkHref, parseLinkValue, resolveLinkValue, serializeLinkValue, validateLinkValue } from "../../cms/types";
import { collectionItemChoices, linkTypeChoices, selectedCollectionItemKey } from "../../lib/link-choices";
import { acceptsMediaFile, contentTypeForFileName, fileNameFromUrl, type MediaFileOption } from "../../lib/media-files";
import { formatFileSize, matchesAccept } from "./file-utils";
import { FrameInput, InputFrame } from "./input";
import { Select } from "./select";
import { MenuItem, menuItemClass, menuLabelClass, MenuPopup, MenuSeparator } from "./menu";
import { frameButtonClass, inputVariants } from "./styles";
import { Tooltip } from "./tooltip";

const LINK_TYPES: Record<LinkType, { label: string; Icon: PhosphorIcon }> = {
  url: { label: "URL", Icon: LinkSimpleIcon },
  page: { label: "Page", Icon: FileTextIcon },
  collection: { label: "Collection item", Icon: StackIcon },
  section: { label: "Page section", Icon: HashIcon },
  email: { label: "Email", Icon: EnvelopeIcon },
  phone: { label: "Phone", Icon: PhoneIcon },
  file: { label: "File", Icon: FileIcon }
};

type LinkControlProps = {
  field: LinkField;
  /** The visible label; the field's name by default. */
  label?: ReactNode;
  value: string;
  onChange: (value: string) => void;
  onFile: (file: File) => void;
  isUploading: boolean;
  readOnly?: boolean;
  /** Id for the hidden file input, so uploads stay addressable per record and field. */
  inputId: string;
  /** A message for this field from outside the control (e.g. the API refused to queue the record). */
  error?: string;
  /** Loads the files already uploaded (the Media Library) for the File type's picker. */
  loadFiles?: () => Promise<MediaFileOption[]>;
};

/**
 * One row: a type menu (its icon is the current type), the destination for
 * that type inline — a text field, or a picker for pages, collection items
 * and files — and, for links that navigate, a new-tab toggle. File links
 * pick from the Media Library or upload, and the row becomes a drop target
 * while a file is dragged over it.
 */
export function LinkControl({ error: externalError, field, label = field.label, value, onChange, onFile, isUploading, readOnly, inputId, loadFiles }: LinkControlProps) {
  const descriptionId = useId();
  const errorId = useId();
  const rowRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const typeChanged = useRef(false);
  const [touched, setTouched] = useState(false);
  const [rejected, setRejected] = useState(false);
  const [dragging, setDragging] = useState(false);

  const parsed = parseLinkValue(value);
  const link: LinkValue = parsed ?? { type: "url", href: "", target: "_self" };
  const resolved = resolveLinkValue(link, field) ?? link;
  const validation = validateLinkValue(value, { field, allowLocalBlob: true });
  const missingDestination = (link.type === "page" || link.type === "section" || link.type === "collection") && Boolean(link.destinationId || link.recordId);
  const acceptHint = field.accept ? ` Use ${field.accept.split(",").map((item) => item.trim()).filter(Boolean).join(", ")}.` : "";
  const error = rejected
    ? `That file type isn't accepted here.${acceptHint}`
    : externalError ?? (touched || missingDestination || (!parsed && value.trim()) ? validation : null);
  const navigable = link.type !== "email" && link.type !== "phone";
  const uploads = link.type === "file" && Boolean(field.bucket);
  const meta = LINK_TYPES[link.type];

  function update(next: Partial<LinkValue>) {
    onChange(serializeLinkValue({ ...link, ...next }));
  }

  function changeType(type: LinkType) {
    if (type === link.type) return;
    typeChanged.current = true;
    setTouched(false);
    setRejected(false);
    onChange(serializeLinkValue({ type, href: "", target: type === "email" || type === "phone" ? "_self" : link.target ?? "_self" }));
  }

  function takeFile(file: File | undefined) {
    if (!file) return;
    if (!matchesAccept(file, field.accept)) {
      setRejected(true);
      return;
    }
    setRejected(false);
    setTouched(true);
    onFile(file);
  }

  const catalogLabel = (link.type === "page" ? field.pages : link.type === "section" ? field.sections : undefined)?.find((option) => option.id === link.destinationId)?.label
    ?? field.collections?.find((item) => item.id === link.collectionId)?.items.find((option) => option.id === link.recordId)?.label
    ?? link.fileName;

  if (readOnly) {
    return (
      <fieldset aria-describedby={field.helpText ? descriptionId : undefined} className="mb-4 min-w-0 border-0 p-0 last:mb-0">
        <Legend required={field.required}>{label}</Legend>
        {field.helpText ? <p className="mb-1 mt-0 text-ui text-cms-subtle" id={descriptionId}>{field.helpText}</p> : null}
        <div className={cn(inputVariants({ tone: "display" }), "min-h-control gap-1.5")}>
          <meta.Icon aria-hidden="true" className="shrink-0 text-cms-subtle" size={13} />
          <span className="sr-only">{meta.label}: </span>
          <span className="min-w-0 truncate text-cms-text">{catalogLabel || resolved.href || "No link"}</span>
          {catalogLabel && resolved.href ? <span className="min-w-0 flex-1 truncate font-mono text-cms-subtle">{resolved.href}</span> : <span className="flex-1" />}
          {navigable && link.target === "_blank" ? <span className="shrink-0 text-cms-subtle">New tab</span> : null}
        </div>
        {validation ? <p className="m-0 mt-1 text-ui text-cms-danger" role="alert">{validation}</p> : null}
      </fieldset>
    );
  }

  const typeMenu = (
    <LinkTypeMenu
      choices={linkTypeChoices(field, link.type)}
      disabled={isUploading}
      finalFocus={() => {
        if (!typeChanged.current) return true;
        typeChanged.current = false;
        return rowRef.current?.querySelector<HTMLElement>("input, [data-frame-focus]") ?? true;
      }}
      onChange={changeType}
      value={link.type}
    />
  );
  const newTab = navigable ? <NewTabToggle disabled={isUploading} onChange={(pressed) => update({ target: pressed ? "_blank" : "_self" })} pressed={link.target === "_blank"} /> : null;
  const describedBy = error ? errorId : undefined;

  // One frame for every type, so switching types keeps the type menu mounted
  // (its popup can then hand focus to the new destination).
  let destination: ReactNode;
  if (link.type === "url" || link.type === "email" || link.type === "phone") {
    const text = TEXT_INPUTS[link.type];
    const display = link.type === "email" ? link.href.replace(/^mailto:/i, "") : link.type === "phone" ? link.href.replace(/^tel:/i, "") : link.href;
    const toHref = (input: string) => (link.type === "email" ? `mailto:${input.replace(/^mailto:/i, "")}` : link.type === "phone" ? `tel:${input.replace(/^tel:/i, "")}` : input);
    destination = (
      <FrameInput
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        aria-label={text.label}
        className="px-2"
        inputMode={text.inputMode}
        onBlur={(event) => {
          setTouched(true);
          const href = toHref(event.target.value);
          const invalid = validateLinkValue({ ...link, href }, { field, allowLocalBlob: true });
          update({ href: invalid ? href : normalizeLinkHref(link.type, href) });
        }}
        onChange={(event) => update({ href: toHref(event.target.value) })}
        placeholder={text.placeholder}
        required={field.required}
        type={text.type}
        value={display}
      />
    );
  } else if (link.type === "page" || link.type === "section") {
    const catalog = (link.type === "page" ? field.pages : field.sections) ?? [];
    destination = catalog.length ? (
      <Select
        ariaLabel={meta.label}
        bare
        onValueChange={(id) => {
          setTouched(true);
          update({ destinationId: id || undefined, href: catalog.find((option) => option.id === id)?.href ?? "" });
        }}
        options={[{ value: "", label: link.type === "page" ? "Choose a page…" : "Choose a section…", placeholder: true }, ...catalog.map((option) => ({ value: option.id, label: option.label, description: option.href }))]}
        value={link.destinationId ?? ""}
      />
    ) : (
      <span className="min-w-0 flex-1 truncate px-2 text-cms-subtle">No {link.type === "page" ? "pages" : "sections"} to choose from</span>
    );
  } else if (link.type === "collection") {
    const choices = collectionItemChoices(field);
    destination = choices.length ? (
      <Select
        ariaLabel="Collection item"
        bare
        onValueChange={(key) => {
          setTouched(true);
          const choice = choices.find((item) => item.key === key);
          update({ collectionId: choice?.collectionId, recordId: choice?.recordId, href: choice?.href ?? "" });
        }}
        options={[{ value: "", label: "Choose an item…", placeholder: true }, ...choices.map((choice) => ({ value: choice.key, label: choice.label, description: choice.href, group: choice.group }))]}
        value={selectedCollectionItemKey(choices, link)}
      />
    ) : (
      <span className="min-w-0 flex-1 truncate px-2 text-cms-subtle">No collection items to choose from</span>
    );
  } else {
    destination = (
      <FilePicker
        accept={field.accept}
        current={link.href ? { href: link.href, fileName: link.fileName || fileNameFromUrl(link.href), size: link.size, contentType: link.contentType } : null}
        describedBy={describedBy}
        isUploading={isUploading}
        loadFiles={loadFiles}
        onPick={(file) => {
          setRejected(false);
          setTouched(true);
          update({ href: file.href, fileName: file.fileName, size: file.size, contentType: file.contentType ?? contentTypeForFileName(file.fileName) });
        }}
        onRemove={() => {
          setRejected(false);
          update({ href: "", fileName: undefined, size: undefined, contentType: undefined });
        }}
        onUpload={uploads ? () => fileInputRef.current?.click() : undefined}
        onUseUrl={() => changeType("url")}
      />
    );
  }

  const row = (
    <InputFrame
      className="h-control gap-0 px-0"
      invalid={Boolean(error)}
      onDragEnter={uploads ? (event) => { if (hasFiles(event)) { event.preventDefault(); setDragging(true); } } : undefined}
      onDragLeave={uploads ? (event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); } : undefined}
      onDragOver={uploads ? (event) => { if (hasFiles(event)) { event.preventDefault(); event.dataTransfer.dropEffect = isUploading ? "none" : "copy"; } } : undefined}
      onDrop={uploads ? (event) => {
        event.preventDefault();
        setDragging(false);
        if (!isUploading) takeFile(event.dataTransfer.files[0]);
      } : undefined}
      ref={rowRef}
    >
      {typeMenu}
      {destination}
      {newTab}
      {uploads && dragging ? (
        <div aria-hidden="true" className="pointer-events-none absolute -inset-px z-1 flex items-center justify-center gap-1.5 rounded-cms border border-dashed border-cms-accent bg-cms-raised text-ui font-medium text-cms-text">
          <UploadIcon aria-hidden="true" size={13} />
          Drop to upload
        </div>
      ) : null}
    </InputFrame>
  );

  return (
    <fieldset aria-describedby={field.helpText ? descriptionId : undefined} className="mb-4 min-w-0 border-0 p-0 last:mb-0">
      <Legend required={field.required}>{label}</Legend>
      {field.helpText ? <p className="mb-1 mt-0 text-ui text-cms-subtle" id={descriptionId}>{field.helpText}</p> : null}
      {row}
      {uploads ? (
        <input
          accept={field.accept}
          aria-hidden="true"
          className="sr-only"
          id={inputId}
          onChange={(event) => {
            takeFile(event.target.files?.[0]);
            event.target.value = "";
          }}
          ref={fileInputRef}
          tabIndex={-1}
          type="file"
        />
      ) : null}
      {error ? <p className="m-0 mt-1 text-ui text-cms-danger" id={errorId} role="alert">{error}</p> : null}
    </fieldset>
  );
}

const TEXT_INPUTS = {
  url: { label: "URL", placeholder: "https://example.com or /about", type: "text", inputMode: "url" },
  email: { label: "Email address", placeholder: "hello@example.com", type: "email", inputMode: "email" },
  phone: { label: "Phone number", placeholder: "+27 21 555 0123", type: "tel", inputMode: "tel" }
} as const;

function hasFiles(event: DragEvent) {
  return Array.from(event.dataTransfer.types).includes("Files");
}

/** Spaced as FormField: 4 under the legend, whether a description or the control comes next. */
function Legend({ children, required }: { children: ReactNode; required?: boolean }) {
  return (
    <legend className={"mb-1 flex items-center gap-1 text-ui font-medium text-cms-muted"}>
      {children}
      {required ? <span aria-hidden="true" className="text-cms-danger">*</span> : null}
    </legend>
  );
}

/** The leading icon button: shows the current type and opens the list of types. */
function LinkTypeMenu({ choices, disabled, finalFocus, onChange, value }: {
  choices: LinkType[];
  disabled?: boolean;
  finalFocus: () => HTMLElement | boolean;
  onChange: (type: LinkType) => void;
  value: LinkType;
}) {
  const { Icon, label } = LINK_TYPES[value];
  return (
    <Menu.Root>
      <Tooltip content={`Link type: ${label}`}>
        <Menu.Trigger aria-label={`Link type: ${label}`} className={cn(frameButtonClass, "rounded-l-cms-sm border-r border-cms-line-strong pl-2 pr-1.5")} disabled={disabled}>
          <Icon aria-hidden="true" size={13} />
          <CaretDownIcon aria-hidden="true" className="text-cms-subtle" size={10} />
        </Menu.Trigger>
      </Tooltip>
      <MenuPopup align="start" className="min-w-44" finalFocus={finalFocus}>
        <Menu.Group>
          <Menu.GroupLabel className={menuLabelClass}>Link to</Menu.GroupLabel>
          <Menu.RadioGroup onValueChange={(next) => onChange(next as LinkType)} value={value}>
            {choices.map((type) => {
              const option = LINK_TYPES[type];
              return (
                <Menu.RadioItem className={menuItemClass} closeOnClick key={type} value={type}>
                  <option.Icon aria-hidden="true" className="shrink-0 text-cms-muted" size={13} />
                  <span className="flex-1">{option.label}</span>
                  <Menu.RadioItemIndicator className="shrink-0 text-cms-accent">
                    <CheckIcon aria-hidden="true" size={13} />
                  </Menu.RadioItemIndicator>
                </Menu.RadioItem>
              );
            })}
          </Menu.RadioGroup>
        </Menu.Group>
      </MenuPopup>
    </Menu.Root>
  );
}

/** Trailing toggle for opening the link in a new tab. */
function NewTabToggle({ disabled, onChange, pressed }: { disabled?: boolean; onChange: (pressed: boolean) => void; pressed: boolean }) {
  return (
    <Tooltip content={pressed ? "Opens in a new tab" : "Opens in this tab"}>
      <button
        aria-label="Open in new tab"
        aria-pressed={pressed}
        className={cn(frameButtonClass, "w-7 rounded-r-cms-sm border-l border-cms-line-strong", pressed && "bg-cms-raised text-cms-accent hover:text-cms-accent")}
        disabled={disabled}
        onClick={() => onChange(!pressed)}
        type="button"
      >
        <ArrowSquareOutIcon aria-hidden="true" size={13} />
      </button>
    </Tooltip>
  );
}

type CurrentFile = { href: string; fileName: string; size?: number; contentType?: string };
type FilesState = { status: "idle" | "loading" | "ready" | "error"; files: MediaFileOption[] };

function fileMeta(file: { size?: number; contentType?: string; fileName: string }) {
  const extension = file.fileName.includes(".") ? file.fileName.split(".").at(-1)?.toUpperCase() : undefined;
  return [extension, file.size ? formatFileSize(file.size) : undefined].filter(Boolean).join(" · ");
}

/**
 * The File type's picker: the files already uploaded (filtered to what the
 * field accepts), then Upload file…, which opens the file chooser. A field
 * without an upload bucket can still pick an uploaded file; in place of
 * Upload it offers to link a URL instead.
 */
function FilePicker({ accept, current, describedBy, isUploading, loadFiles, onPick, onRemove, onUpload, onUseUrl }: {
  accept?: string;
  current: CurrentFile | null;
  describedBy?: string;
  isUploading: boolean;
  loadFiles?: () => Promise<MediaFileOption[]>;
  onPick: (file: MediaFileOption) => void;
  onRemove: () => void;
  /** Opens the file chooser; omitted when the field has no upload bucket. */
  onUpload?: () => void;
  onUseUrl: () => void;
}) {
  const [state, setState] = useState<FilesState>({ status: "idle", files: [] });
  const load = useCallback(() => {
    if (!loadFiles) {
      setState({ status: "ready", files: [] });
      return;
    }
    setState((previous) => ({ status: "loading", files: previous.files }));
    loadFiles()
      .then((files) => setState({ status: "ready", files }))
      .catch(() => setState((previous) => ({ status: "error", files: previous.files })));
  }, [loadFiles]);

  const files = state.files.filter((file) => acceptsMediaFile(file, accept));
  const listed = current && !files.some((file) => file.href === current.href)
    ? [{ id: "current", label: current.fileName, href: current.href, fileName: current.fileName, size: current.size, contentType: current.contentType }, ...files]
    : files;

  return (
    <Menu.Root onOpenChange={(open) => { if (open && state.status !== "loading") load(); }}>
      <Menu.Trigger
        aria-describedby={describedBy}
        aria-label={current ? `File: ${current.fileName}` : "Choose a file"}
        className="flex min-h-6.5 min-w-0 flex-1 cursor-default items-center gap-1.5 self-stretch px-2 text-left outline-none disabled:cursor-not-allowed"
        data-frame-focus=""
        disabled={isUploading}
      >
        {isUploading ? (
          <>
            <SpinnerGapIcon aria-hidden="true" className="shrink-0 animate-spin text-cms-muted" size={13} />
            <span className="min-w-0 flex-1 truncate text-cms-muted">Uploading…</span>
          </>
        ) : current ? (
          <>
            <span className="min-w-0 truncate text-cms-text">{current.fileName}</span>
            <span className="min-w-0 flex-1 truncate text-ui text-cms-subtle">{fileMeta(current)}</span>
          </>
        ) : (
          <span className="min-w-0 flex-1 truncate text-cms-subtle">Choose a file…</span>
        )}
        <CaretUpDownIcon aria-hidden="true" className="shrink-0 text-cms-subtle" size={13} />
      </Menu.Trigger>
      <MenuPopup align="start" className="w-(--anchor-width) min-w-64 max-w-[min(26rem,calc(100vw-1rem))]" collisionPadding={8}>
        <Menu.Group>
          <Menu.GroupLabel className={menuLabelClass}>Uploaded files</Menu.GroupLabel>
          <div className="max-h-60 overflow-y-auto">
            {state.status === "loading" && listed.length === 0 ? (
              <p className="m-0 flex items-center gap-1.5 px-2 py-1.5 text-cms-subtle">
                <SpinnerGapIcon aria-hidden="true" className="animate-spin" size={12} />
                Loading files…
              </p>
            ) : null}
            {state.status === "ready" && listed.length === 0 ? (
              <p className="m-0 px-2 py-1.5 text-cms-subtle">{state.files.length ? "No uploaded files of an accepted type." : "No uploaded files yet."}</p>
            ) : null}
            <Menu.RadioGroup
              onValueChange={(href) => {
                const file = listed.find((item) => item.href === href);
                if (file) onPick(file);
              }}
              value={current?.href ?? ""}
            >
              {listed.map((file) => (
                <Menu.RadioItem className={cn(menuItemClass, "items-start")} closeOnClick key={file.href} value={file.href}>
                  <FileTextIcon aria-hidden="true" className="mt-0.5 shrink-0 text-cms-muted" size={13} />
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="truncate text-cms-text">{file.label}</span>
                    {fileMeta(file) ? <span className="truncate text-micro text-cms-subtle">{fileMeta(file)}</span> : null}
                  </span>
                  <Menu.RadioItemIndicator className="mt-0.5 shrink-0 text-cms-accent">
                    <CheckIcon aria-hidden="true" size={13} />
                  </Menu.RadioItemIndicator>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </div>
          {state.status === "error" ? (
            <Menu.Item className={menuItemClass} closeOnClick={false} onClick={load}>
              <ArrowCounterClockwiseIcon aria-hidden="true" className="shrink-0 text-cms-danger" size={13} />
              <span className="text-cms-danger">Couldn't load files. Try again</span>
            </Menu.Item>
          ) : null}
        </Menu.Group>
        <MenuSeparator className="-mx-1" />
        {onUpload ? (
          <MenuItem icon={<UploadIcon aria-hidden="true" size={13} />} onClick={onUpload}>
            Upload file…
          </MenuItem>
        ) : (
          <MenuItem icon={<LinkSimpleIcon aria-hidden="true" size={13} />} onClick={onUseUrl}>
            Link to a URL instead
          </MenuItem>
        )}
        {current ? (
          <MenuItem icon={<XIcon aria-hidden="true" size={13} />} onClick={onRemove}>
            Remove file
          </MenuItem>
        ) : null}
      </MenuPopup>
    </Menu.Root>
  );
}
