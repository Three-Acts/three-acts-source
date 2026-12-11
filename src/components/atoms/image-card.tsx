import { useState } from "react";
import { Field } from "@base-ui/react/field";
import { Image as ImageIcon } from "lucide-react";
import type { ImageValue } from "../../cms/types";
import { AssetTile } from "./asset-tile";
import { fileNameFromImage, formatFileSize } from "./file-utils";
import { Input } from "./input";
import { ReadOnlyHint } from "./read-only-hint";

type ImageCardProps = {
  image: ImageValue;
  accept?: string;
  readOnly?: boolean;
  isUploading?: boolean;
  /** Alt-text edits; omitted in read-only mode, where the alt just displays. */
  onAltChange?: (alt: string) => void;
  /** Hide the caption input for decorative assets such as favicons. */
  showAltText?: boolean;
  /** Per-item replace; omitted when the card has no replace action. */
  onReplace?: (file: File) => void;
  onDelete?: () => void;
  /** Fired when a Replace pick fails the `accept` filter, so the control can show its rejection note. */
  onRejected?: () => void;
  /** Id for the replace file input; required when `onReplace` is set. */
  replaceInputId?: string;
  /** What Replace and Delete act on, e.g. "cover image". */
  object?: string;
  /** The control's `RejectedNote` id while a refused file is shown; describes Replace. */
  rejectedNoteId?: string;
};

/**
 * Single image card, composed from `AssetTile` pieces: a proportion-preserving
 * preview left, filename + resolution/size meta + alt caption + Replace and
 * quiet Delete right.
 */
export function ImageCard({
  image,
  accept,
  readOnly,
  isUploading,
  onAltChange,
  showAltText = true,
  onReplace,
  onDelete,
  onRejected,
  replaceInputId,
  object = "image",
  rejectedNoteId
}: ImageCardProps) {
  const [mediaFailed, setMediaFailed] = useState(false);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);

  const fileName = fileNameFromImage(image);
  const resolution = image.width && image.height ? `${image.width} × ${image.height}` : naturalSize ? `${naturalSize.width} × ${naturalSize.height}` : null;
  const intrinsicWidth = image.width ?? naturalSize?.width;
  const intrinsicHeight = image.height ?? naturalSize?.height;
  const aspectRatio = intrinsicWidth && intrinsicHeight ? intrinsicWidth / intrinsicHeight : 1;
  const sizeLabel = image.size !== undefined ? formatFileSize(image.size) : null;
  const detailLabel = [resolution, sizeLabel].filter(Boolean).join(" · ");
  const canReplace = Boolean(onReplace && replaceInputId) && !readOnly;
  const canDelete = Boolean(onDelete) && !readOnly;

  return (
    <AssetTile.Root label={fileName} stackOnNarrow>
      <AssetTile.Preview aspectRatio={aspectRatio}>
        {mediaFailed ? (
          <AssetTile.Icon>
            <ImageIcon aria-hidden="true" className="text-cms-muted" size={22} />
          </AssetTile.Icon>
        ) : (
          <img
            alt={image.alt ?? ""}
            className="absolute inset-0 h-full w-full object-contain"
            draggable={false}
            onError={() => setMediaFailed(true)}
            onLoad={(event) => {
              const target = event.currentTarget;
              setNaturalSize({ width: target.naturalWidth, height: target.naturalHeight });
            }}
            src={image.src}
          />
        )}
      </AssetTile.Preview>

      <AssetTile.Details>
        <div className="min-w-0 px-0.5">
          <AssetTile.Title>{fileName}</AssetTile.Title>
          {detailLabel ? <AssetTile.Meta>{detailLabel}</AssetTile.Meta> : null}
        </div>

        {showAltText ? (
          <AssetTile.Caption>
            {readOnly ? (
              // ImageCard Layout=Read-only: the alt text as a locked input.
              <Field.Root className="grid gap-1">
                <Field.Label className="px-0.5 text-ui text-cms-muted">
                  Alt text<span className="sr-only"> for {fileName}</span>
                </Field.Label>
                <Input className="text-cms-muted" placeholder="No alt text" readOnly trailing={<ReadOnlyHint />} value={image.alt ?? ""} />
              </Field.Root>
            ) : (
              // Its own Field: inside the image field's Field the input would be
              // labelled by "Cover image" (aria-labelledby beats aria-label).
              // The label stays visible once the placeholder is replaced by text.
              <Field.Root className="grid gap-1">
                <Field.Label className="px-0.5 text-ui text-cms-muted">
                  Alt text<span className="sr-only"> for {fileName}</span>
                </Field.Label>
                <Input data-asset-alt-text onChange={(event) => onAltChange?.(event.target.value)} placeholder="Describe the image for screen readers" value={image.alt ?? ""} />
              </Field.Root>
            )}
          </AssetTile.Caption>
        ) : null}

        {canReplace || canDelete ? (
          <AssetTile.Actions>
            {canReplace ? (
              <AssetTile.Replace
                accept={accept}
                describedBy={rejectedNoteId}
                inputId={replaceInputId as string}
                isUploading={isUploading}
                object={object}
                onFile={(file) => onReplace?.(file)}
                onRejected={onRejected}
              />
            ) : null}
            <AssetTile.Delete object={object} onClick={canDelete ? onDelete : undefined} />
          </AssetTile.Actions>
        ) : null}
      </AssetTile.Details>
    </AssetTile.Root>
  );
}
