import { useState } from "react";
import { ImageOff } from "lucide-react";
import { parseImageGallery, parseImageValue, type CmsCollectionSummary, type CmsRecord, type CmsRecordValue } from "../../cms/types";
import { BodyContent } from "../rich-text/body-content";
import "../rich-text/prose.css";

function previewImage(collection: CmsCollectionSummary, value: CmsRecordValue) {
  const field = collection.fields.find((candidate) => candidate.key === collection.preview?.image);
  if (!field) return null;
  return field.type === "image-gallery" ? parseImageGallery(value)[0] ?? null : parseImageValue(value);
}

/**
 * Registry-driven content preview (`collection.preview`): title, optional
 * lede and image (an image field, or the first image of a gallery), and the
 * rich-text body rendered through the same AST the public site uses. It
 * never interprets HTML. Renders nothing for collections without a preview.
 *
 * Heading levels nest under the editor header's h2 (the record title): the
 * preview title is an h3 and the body's `##`/`###` render as h4/h5, so the
 * outline never inverts however the body is written.
 */
export function RecordPreview({ collection, record }: { collection: CmsCollectionSummary; record: CmsRecord }) {
  const preview = collection.preview;
  const values = record.values;
  const [failedImage, setFailedImage] = useState<string | null>(null);

  if (!preview) return null;

  const title = String(values[preview.title] ?? "").trim();
  const lede = preview.lede ? String(values[preview.lede] ?? "").trim() : "";
  const image = preview.image ? previewImage(collection, values[preview.image]) : null;

  return (
    <section aria-label="Content preview" className="px-4 py-6 sm:px-6">
      <p className="mb-6 border-b border-cms-line pb-4 text-ui text-cms-muted">Draft preview of the content. The published site controls the final layout.</p>
      <article className="w-full">
        <header className="mb-7">
          <h3 className="m-0 text-2xl font-semibold leading-tight tracking-tight text-cms-text sm:text-3xl">{title || "Untitled"}</h3>
          {lede ? <p className="mb-0 mt-4 text-base leading-7 text-cms-muted">{lede}</p> : null}
        </header>
        {image?.src ? (
          failedImage === image.src ? (
            <div className="mb-7 flex min-h-32 items-center justify-center gap-2 rounded-cms border border-cms-line text-ui text-cms-muted"><ImageOff aria-hidden="true" size={18} />The image is unavailable in this preview.</div>
          ) : <img alt={image.alt || ""} className="mb-7 max-h-96 w-full rounded-cms object-cover" onError={() => setFailedImage(image.src)} src={image.src} />
        ) : null}
        <BodyContent body={String(values[preview.body] ?? "")} empty={<p>Add body text to see the preview.</p>} headingLevel={4} />
      </article>
    </section>
  );
}
