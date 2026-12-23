import { useRef, useState } from "react";
import { ImageIcon, SpinnerGapIcon } from "@phosphor-icons/react";
import { cn } from "../../lib/class-names";
import { imageSrc } from "../../cms/types";
import type { CmsRecordValue, ImageField } from "../../cms/types";
import { focusRing, FormField } from "../atoms";

type FaviconPickerProps = {
  field: ImageField;
  value: CmsRecordValue;
  uploading: boolean;
  onUpload: (file: File) => void;
};

/**
 * The favicon as a 48px tile, the size it reads at: the current icon, or an
 * image glyph before there is one. Clicking it picks a replacement.
 */
export function FaviconPicker({ field, onUpload, uploading, value }: FaviconPickerProps) {
  const input = useRef<HTMLInputElement>(null);
  const src = imageSrc(value);
  // A favicon that doesn't load shows the glyph instead of a broken image.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src) && failedSrc !== src;

  return (
    <FormField description={field.helpText} label={field.label}>
      <button
        aria-label={src ? `Replace the ${field.label.toLowerCase()}` : `Choose a ${field.label.toLowerCase()}`}
        className={cn(
          "grid size-12 place-items-center overflow-hidden rounded-cms-lg border border-cms-line-strong bg-cms-bg text-cms-muted transition-colors hover:bg-cms-surface hover:text-cms-text disabled:cursor-progress",
          focusRing
        )}
        disabled={uploading}
        onClick={() => input.current?.click()}
        type="button"
      >
        {uploading ? (
          <SpinnerGapIcon aria-hidden="true" className="animate-spin" size={16} />
        ) : showImage ? (
          <img alt="" className="size-8 object-contain" onError={() => setFailedSrc(src)} src={src} />
        ) : (
          <ImageIcon aria-hidden="true" size={16} />
        )}
      </button>
      <input
        accept={field.accept}
        // The button above is the control; this only holds the chosen file.
        aria-hidden="true"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onUpload(file);
        }}
        ref={input}
        tabIndex={-1}
        type="file"
      />
    </FormField>
  );
}
