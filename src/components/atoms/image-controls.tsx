import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DragEvent, KeyboardEvent } from "react";
import { Popover } from "@base-ui/react/popover";
import { Image as ImageIcon, Loader2, MoreHorizontal, Plus } from "lucide-react";
import { cn } from "../../lib/class-names";
import { parseImageGallery, parseImageValue } from "../../cms/types";
import type { ImageGalleryField, ImageField, ImageValue } from "../../cms/types";
import { AssetTile, rejectedNoteId } from "./asset-tile";
import { FileDropZone } from "./file-drop-zone";
import { assetObjectName, fileNameFromImage, matchesAccept, type NaturalSize } from "./file-utils";
import { IconButton } from "./icon-button";
import { ImageCard } from "./image-card";
import { ImageMenuPopup } from "./image-menu";
import { focusRing } from "./styles";

type RestoreTarget = "alt" | "browse";

/** Restore focus only when the action had focus and it has not since moved elsewhere. */
function useMediaActionFocus(value: string, isUploading: boolean) {
  const rootRef = useRef<HTMLDivElement>(null);
  const browseRef = useRef<HTMLButtonElement>(null);
  const previousValue = useRef(value);
  const pending = useRef<{ target: RestoreTarget; initiator: Element; value: string } | null>(null);
  const setRootRef = useCallback((node: HTMLDivElement | null) => { rootRef.current = node; }, []);
  const setBrowseRef = useCallback((node: HTMLButtonElement | null) => { browseRef.current = node; }, []);

  function remember(target: RestoreTarget) {
    const active = document.activeElement;
    if (active instanceof Element && rootRef.current?.contains(active)) {
      pending.current = { target, initiator: active, value };
    }
  }

  useLayoutEffect(() => {
    if (previousValue.current === value) return;
    previousValue.current = value;
    const action = pending.current;
    pending.current = null;
    if (!action) return;
    const active = document.activeElement;
    if (active !== action.initiator && active !== document.body && active !== document.documentElement) return;
    if (action.target === "browse") browseRef.current?.focus();
    else rootRef.current?.querySelector<HTMLInputElement>("[data-asset-alt-text]")?.focus();
  }, [value]);

  // A rejected or failed upload leaves the value alone; discard its pending
  // restoration when the request settles so a later unrelated update can't steal focus.
  useEffect(() => {
    if (!isUploading && pending.current?.value === value) pending.current = null;
  }, [isUploading, value]);

  return [setRootRef, setBrowseRef, remember] as const;
}


type ImageControlProps = {
  field: ImageField;
  /** Stored value: ImageValue JSON or a legacy plain URL. */
  value: string;
  inputId: string;
  isUploading: boolean;
  onFile: (file: File) => void;
  onClear: () => void;
  onAltChange: (alt: string) => void;
  readOnly?: boolean;
};

/** Single image: an empty dropzone, or the populated full-width image card. */
export function ImageControl({ field, value, inputId, isUploading, onFile, onClear, onAltChange, readOnly }: ImageControlProps) {
  const [hasRejectedFile, setHasRejectedFile] = useState(false);
  const [setRootRef, setBrowseRef, rememberFocus] = useMediaActionFocus(value, isUploading);
  const image = parseImageValue(value);

  if (!image) {
    if (readOnly) {
      return <p className="m-0 text-ui text-cms-subtle">No image</p>;
    }

    return (
      <div className="grid gap-1.5" ref={setRootRef}>
        <FileDropZone
          accept={field.accept}
          describedBy={hasRejectedFile ? rejectedNoteId(inputId) : undefined}
          icon={<ImageIcon aria-hidden="true" className="text-cms-muted" size={16} />}
          inputId={inputId}
          browseButtonRef={setBrowseRef}
          isUploading={isUploading}
          onFiles={(files) => {
            const file = files[0];
            if (file) {
              setHasRejectedFile(false);
              rememberFocus("alt");
              onFile(file);
            }
          }}
          onRejected={() => setHasRejectedFile(true)}
          subtitle="or click to browse for a file"
          title="Drag your image here"
        />
        <AssetTile.RejectedNote id={rejectedNoteId(inputId)} visible={hasRejectedFile} />
      </div>
    );
  }

  return (
    <div className="grid gap-1.5" ref={setRootRef}>
      <ImageCard
        accept={field.accept}
        image={image}
        showAltText={field.altText !== false}
        isUploading={isUploading}
        object={assetObjectName(field.label, "image")}
        onAltChange={onAltChange}
        onDelete={() => {
          rememberFocus("browse");
          onClear();
        }}
        onRejected={() => setHasRejectedFile(true)}
        onReplace={(file) => {
          setHasRejectedFile(false);
          rememberFocus("alt");
          onFile(file);
        }}
        readOnly={readOnly}
        rejectedNoteId={hasRejectedFile ? rejectedNoteId(inputId) : undefined}
        replaceInputId={inputId}
      />
      <AssetTile.RejectedNote id={rejectedNoteId(inputId)} visible={hasRejectedFile} />
    </div>
  );
}

type ImageGalleryControlProps = {
  field: ImageGalleryField;
  /** Stored value: ImageValue[] JSON (or empty); legacy plain URLs are supported only by ImageControl. */
  value: string;
  /** Base id; the add input and per-item replace inputs derive theirs from it. */
  inputIdBase: string;
  isUploading: boolean;
  onAddFiles: (files: File[]) => void;
  onReplaceItem: (index: number, file: File) => void;
  onRemoveItem: (index: number) => void;
  onAltChange: (index: number, alt: string) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  readOnly?: boolean;
};

type GalleryFocusTarget = { kind: "tile"; index: number } | { kind: "add" };
/** `until`: the request waits for the change it is about (a replacement landing), not any change (alt text typed meanwhile). */
type GalleryFocusRequest = { target: GalleryFocusTarget; value: string; until?: (next: string) => boolean };

/**
 * Deleting or replacing an image removes the tile (and its open menu), and
 * filling the last slot removes the Add tile. Once the value changes, put
 * focus on the tile now at that position or on Add, but only when focus fell
 * to the page or is still in the gallery.
 */
function useGalleryFocus(value: string, isUploading: boolean) {
  const rootRef = useRef<HTMLDivElement>(null);
  const previousValue = useRef(value);
  const pending = useRef<GalleryFocusRequest | null>(null);

  useLayoutEffect(() => {
    if (previousValue.current === value) return;
    previousValue.current = value;
    const action = pending.current;
    if (action?.until && !action.until(value)) return;
    pending.current = null;
    const root = rootRef.current;
    if (!action || !root) return;
    const active = document.activeElement;
    if (active && active !== document.body && active !== document.documentElement && !root.contains(active)) return;
    const tiles = root.querySelectorAll<HTMLElement>("[data-gallery-tile]");
    const add = root.querySelector<HTMLElement>("[data-gallery-add]:not(:disabled)");
    const tile = action.target.kind === "tile" ? tiles[Math.min(action.target.index, tiles.length - 1)] : undefined;
    // With no tiles left, the empty drop zone's Browse files is the only button.
    const target = tile ?? add ?? tiles[tiles.length - 1] ?? root.querySelector<HTMLElement>("button:not(:disabled)");
    target?.focus({ preventScroll: true });
  }, [value]);

  // A refused or failed upload never makes its change; drop its request once
  // the upload settles so a later, unrelated change can't move focus.
  useEffect(() => {
    const action = pending.current;
    if (!isUploading && action && (action.until ? !action.until(value) : action.value === value)) pending.current = null;
  }, [isUploading, value]);

  const request = useCallback((target: GalleryFocusTarget, until?: (next: string) => boolean) => {
    pending.current = { target, value, until };
  }, [value]);

  return [rootRef, request] as const;
}

const tileClass = "h-27 w-36 overflow-hidden rounded-cms border";

/**
 * Gallery (Figma GalleryField). The whole field is the drop zone: image-only
 * tiles in a wrapping grid, then an Add tile. Drag a tile to reorder it (no
 * handle), or focus it and use the arrow keys, Home or End; moves are
 * announced. Each tile's menu button opens `ImageMenuPopup` for the file's
 * details, alt text, Replace, Download and Delete. Empty is a plain
 * `FileDropZone`; read-only drops the drop zone and the Add tile.
 */
export function ImageGalleryControl({
  field,
  value,
  inputIdBase,
  isUploading,
  onAddFiles,
  onReplaceItem,
  onRemoveItem,
  onAltChange,
  onReorder,
  readOnly
}: ImageGalleryControlProps) {
  const [hasRejectedFile, setHasRejectedFile] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [isFileOver, setIsFileOver] = useState(false);
  // dragenter/dragleave fire per child crossed; the field is left when they balance.
  const fileDragDepth = useRef(0);
  // What the current upload is for, so its spinner sits where the image will appear.
  const [busy, setBusy] = useState<{ adding: number; replacing: number | null }>({ adding: 0, replacing: null });
  const [announcement, setAnnouncement] = useState("");
  const addInputRef = useRef<HTMLInputElement>(null);
  const [rootRef, requestFocus] = useGalleryFocus(value, isUploading);

  const items: ImageValue[] = parseImageGallery(value);
  const remaining = field.maxItems === undefined ? Infinity : Math.max(0, field.maxItems - items.length);
  const atMax = remaining === 0;
  const canAdd = !readOnly && !atMax && !isUploading;
  const rejectedId = rejectedNoteId(inputIdBase);
  const addInputId = `${inputIdBase}-add`;
  const keyOccurrences = new Map<string, number>();

  function addFiles(files: File[], restoreFocus: boolean) {
    const valid = files.filter((file) => matchesAccept(file, field.accept));
    // Report a refusal after accepting the rest, as `FileDropZone` does.
    setHasRejectedFile(valid.length < files.length);
    if (valid.length === 0) return;
    setBusy({ adding: Math.min(valid.length, remaining), replacing: null });
    if (restoreFocus) requestFocus({ kind: "add" });
    onAddFiles(valid);
  }

  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= items.length) return;
    requestFocus({ kind: "tile", index: to });
    onReorder(from, to);
    setAnnouncement(`Image ${from + 1} moved to position ${to + 1} of ${items.length}.`);
  }

  function handleTileKeyDown(index: number, event: KeyboardEvent<HTMLElement>) {
    if (event.target !== event.currentTarget || readOnly || isUploading) return;
    const to =
      event.key === "ArrowLeft" || event.key === "ArrowUp" ? index - 1
      : event.key === "ArrowRight" || event.key === "ArrowDown" ? index + 1
      : event.key === "Home" ? 0
      : event.key === "End" ? items.length - 1
      : null;
    if (to === null) return;
    event.preventDefault();
    move(index, to);
  }

  function endTileDrag() {
    setDragIndex(null);
    setDropIndex(null);
  }

  // Files dragged from outside the page onto the field itself (not an open
  // image menu, whose events bubble here through its portal); a tile being
  // reordered carries no files.
  function isFileDrag(event: DragEvent<HTMLElement>) {
    return !readOnly && dragIndex === null && Boolean(event.dataTransfer?.types.includes("Files")) && event.currentTarget.contains(event.target as Node);
  }

  function handleFileDragEnter(event: DragEvent<HTMLElement>) {
    if (!isFileDrag(event)) return;
    fileDragDepth.current += 1;
    handleFileDragOver(event);
  }

  function handleFileDragOver(event: DragEvent<HTMLElement>) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = canAdd ? "copy" : "none";
    setIsFileOver(canAdd);
  }

  function handleFileDragLeave(event: DragEvent<HTMLElement>) {
    if (!isFileDrag(event)) return;
    fileDragDepth.current = Math.max(0, fileDragDepth.current - 1);
    if (fileDragDepth.current === 0) setIsFileOver(false);
  }

  function handleFileDrop(event: DragEvent<HTMLElement>) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    fileDragDepth.current = 0;
    setIsFileOver(false);
    if (canAdd) addFiles(Array.from(event.dataTransfer.files), false);
  }

  if (items.length === 0) {
    if (readOnly) return <p className="m-0 text-ui text-cms-subtle">No images</p>;

    return (
      <div className="grid gap-1.5" ref={rootRef}>
        <FileDropZone
          accept={field.accept}
          describedBy={hasRejectedFile ? rejectedId : undefined}
          icon={<ImageIcon aria-hidden="true" className="text-cms-muted" size={16} />}
          inputId={addInputId}
          isUploading={isUploading}
          multiple
          onFiles={(files) => {
            setHasRejectedFile(false);
            setBusy({ adding: Math.min(files.length, remaining), replacing: null });
            requestFocus({ kind: "add" });
            onAddFiles(files);
          }}
          onRejected={() => setHasRejectedFile(true)}
          subtitle="or click to browse for files"
          title="Drag your images here"
        />
        <AssetTile.RejectedNote id={rejectedId} visible={hasRejectedFile} />
      </div>
    );
  }

  const uploadingTiles = isUploading ? busy.adding : 0;

  return (
    <div className="grid gap-1.5" ref={rootRef}>
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
      <div
        className={cn(
          !readOnly && "rounded-cms border border-dashed border-cms-line-strong bg-cms-surface p-2 transition-colors",
          isFileOver && "border-cms-accent bg-cms-raised"
        )}
        data-file-over={isFileOver ? "" : undefined}
        onDragEnter={handleFileDragEnter}
        onDragLeave={handleFileDragLeave}
        onDragOver={handleFileDragOver}
        onDrop={handleFileDrop}
      >
        <ul aria-busy={isUploading || undefined} aria-label={`${field.label} images`} className="m-0 flex list-none flex-wrap gap-2 p-0">
          {items.map((image, index) => {
            const occurrence = (keyOccurrences.get(image.src) ?? 0) + 1;
            keyOccurrences.set(image.src, occurrence);
            const draggable = !readOnly && !isUploading;

            return (
              <GalleryTile
                accept={field.accept}
                count={items.length}
                draggable={draggable}
                image={image}
                index={index}
                isDragging={dragIndex === index}
                isDropTarget={dropIndex === index && dragIndex !== index}
                isReplacing={isUploading && busy.replacing === index}
                isUploading={isUploading}
                key={`${image.src}#${occurrence}`}
                onAltChange={(alt) => onAltChange(index, alt)}
                onDelete={() => {
                  requestFocus({ kind: "tile", index });
                  onRemoveItem(index);
                }}
                onDragEnd={endTileDrag}
                onDragOver={(event) => {
                  if (dragIndex === null) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  setDropIndex(index);
                }}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "move";
                  // Some browsers start a drag only once it carries data.
                  event.dataTransfer.setData("text/plain", fileNameFromImage(image));
                  setDragIndex(index);
                }}
                onDrop={(event) => {
                  if (dragIndex === null) return;
                  event.preventDefault();
                  const from = dragIndex;
                  endTileDrag();
                  move(from, index);
                }}
                onKeyDown={(event) => handleTileKeyDown(index, event)}
                onRejected={() => setHasRejectedFile(true)}
                onReplace={(file) => {
                  setHasRejectedFile(false);
                  setBusy({ adding: 0, replacing: index });
                  // Wait for the new image; alt text typed meanwhile also changes the value.
                  requestFocus({ kind: "tile", index }, (next) => parseImageGallery(next)[index]?.src !== image.src);
                  onReplaceItem(index, file);
                }}
                readOnly={readOnly}
                rejectedNoteId={hasRejectedFile ? rejectedId : undefined}
                replaceInputId={`${inputIdBase}-${index}`}
              />
            );
          })}
          {Array.from({ length: uploadingTiles }, (_, index) => (
            <li className={cn(tileClass, "grid place-items-center border-cms-line bg-cms-bg")} key={`uploading-${index}`}>
              <Loader2 aria-hidden="true" className="animate-spin text-cms-text" size={16} />
              <span className="sr-only">Uploading image</span>
            </li>
          ))}
          {readOnly ? null : (
            <li className="flex">
              {atMax ? (
                <p className={cn(tileClass, "m-0 grid place-items-center border-dashed border-cms-line-strong text-ui text-cms-subtle")}>
                  Maximum reached<span className="sr-only">: {field.maxItems} images</span>
                </p>
              ) : (
                <button
                  aria-describedby={hasRejectedFile ? rejectedId : undefined}
                  className={cn(
                    tileClass,
                    "flex flex-col items-center justify-center gap-1.5 border-dashed border-cms-line-strong text-ui text-cms-muted transition-colors hover:bg-cms-raised hover:text-cms-text disabled:cursor-progress disabled:hover:bg-transparent disabled:hover:text-cms-muted",
                    focusRing
                  )}
                  data-gallery-add=""
                  disabled={!canAdd}
                  onClick={() => addInputRef.current?.click()}
                  type="button"
                >
                  <Plus aria-hidden="true" size={16} />
                  {isFileOver ? "Drop to add" : "Add images"}
                </button>
              )}
            </li>
          )}
        </ul>
        {readOnly ? null : (
          <input
            accept={field.accept}
            aria-label={`Add images to ${field.label}`}
            className="sr-only"
            disabled={!canAdd}
            id={addInputId}
            multiple
            onChange={(event) => {
              addFiles(Array.from(event.target.files ?? []), true);
              event.target.value = "";
            }}
            ref={addInputRef}
            tabIndex={-1}
            type="file"
          />
        )}
      </div>
      <AssetTile.RejectedNote id={rejectedId} visible={hasRejectedFile} />
    </div>
  );
}

type GalleryTileProps = {
  accept?: string;
  count: number;
  draggable: boolean;
  image: ImageValue;
  index: number;
  isDragging: boolean;
  isDropTarget: boolean;
  isReplacing: boolean;
  isUploading: boolean;
  onAltChange: (alt: string) => void;
  onDelete: () => void;
  onDragEnd: () => void;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDragStart: (event: DragEvent<HTMLElement>) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  onRejected: () => void;
  onReplace: (file: File) => void;
  readOnly?: boolean;
  rejectedNoteId?: string;
  replaceInputId: string;
};

/** One gallery image (Figma GalleryField / Item): the picture, and a menu button shown on hover, focus or while open. */
function GalleryTile({
  accept,
  count,
  draggable,
  image,
  index,
  isDragging,
  isDropTarget,
  isReplacing,
  isUploading,
  onAltChange,
  onDelete,
  onDragEnd,
  onDragOver,
  onDragStart,
  onDrop,
  onKeyDown,
  onRejected,
  onReplace,
  readOnly,
  rejectedNoteId,
  replaceInputId
}: GalleryTileProps) {
  const [mediaFailed, setMediaFailed] = useState(false);
  const [naturalSize, setNaturalSize] = useState<NaturalSize | null>(null);
  const fileName = fileNameFromImage(image);
  // The open menu is portalled, but its events bubble through the tile: only the tile's own count.
  const own = <E extends DragEvent<HTMLElement>>(handler: (event: E) => void) => (event: E) => {
    if (event.currentTarget.contains(event.target as Node)) handler(event);
  };

  return (
    <li className="flex">
      <article
        aria-description={readOnly ? undefined : "Drag to reorder, or use the arrow keys, Home or End."}
        aria-label={`Image ${index + 1} of ${count}: ${fileName}`}
        className={cn(
          tileClass,
          "group relative border-cms-line bg-cms-bg transition-[border-color,opacity] hover:border-cms-line-strong",
          focusRing,
          draggable && "cursor-grab",
          isDragging && "opacity-50",
          // Over the image, which would hide an inset ring.
          isDropTarget && "outline-2 outline-solid -outline-offset-2 outline-cms-accent"
        )}
        data-gallery-tile=""
        draggable={draggable}
        onDragEnd={own(onDragEnd)}
        onDragOver={own(onDragOver)}
        onDragStart={own(onDragStart)}
        onDrop={own(onDrop)}
        onKeyDown={onKeyDown}
        tabIndex={readOnly ? undefined : 0}
      >
        {mediaFailed ? (
          <span className="grid h-full place-items-center">
            <ImageIcon aria-hidden="true" className="text-cms-muted" size={20} />
          </span>
        ) : (
          <img
            alt={image.alt ?? ""}
            className="h-full w-full object-cover"
            draggable={false}
            onError={() => setMediaFailed(true)}
            onLoad={(event) => setNaturalSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
            src={image.src}
          />
        )}
        {isReplacing ? (
          <span className="absolute inset-0 grid place-items-center bg-cms-bg/80">
            <Loader2 aria-hidden="true" className="animate-spin text-cms-text" size={16} />
            <span className="sr-only">Uploading replacement</span>
          </span>
        ) : null}
        <Popover.Root>
          <Popover.Trigger
            aria-label={`Details for ${fileName}`}
            render={
              <IconButton className="absolute right-1.5 top-1.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-has-[:focus-visible]:opacity-100 data-popup-open:bg-cms-elevated data-popup-open:opacity-100 pointer-coarse:opacity-100" />
            }
          >
            <MoreHorizontal aria-hidden="true" size={14} />
          </Popover.Trigger>
          <ImageMenuPopup
            accept={accept}
            image={image}
            isUploading={isUploading}
            naturalSize={naturalSize}
            object={`image ${index + 1} of ${count}`}
            onAltChange={onAltChange}
            onDelete={isUploading ? undefined : onDelete}
            onRejected={onRejected}
            onReplace={isUploading ? undefined : onReplace}
            readOnly={readOnly}
            rejectedNoteId={rejectedNoteId}
            replaceInputId={replaceInputId}
          />
        </Popover.Root>
      </article>
    </li>
  );
}
