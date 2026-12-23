import { CmsError } from "../cms/types";

export type ImageDimensions = { width: number; height: number };

/**
 * Reads pixel dimensions from an in-browser `File` without uploading it.
 * Never rejects: anything unreadable (non-image, corrupt, no browser APIs)
 * resolves to `null` so uploads still succeed, just without dimensions.
 */
export function getImageDimensions(file: File): Promise<ImageDimensions | null> {
  if (typeof window === "undefined" || !file.type.startsWith("image/")) {
    return Promise.resolve(null);
  }

  if (typeof createImageBitmap === "function") {
    return createImageBitmap(file).then(
      (bitmap) => {
        const dimensions = { width: bitmap.width, height: bitmap.height };
        bitmap.close();
        return dimensions;
      },
      () => readViaElement(file)
    );
  }

  return readViaElement(file);
}

function readViaElement(file: File): Promise<ImageDimensions | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();

    function done(dimensions: ImageDimensions | null) {
      URL.revokeObjectURL(url);
      resolve(dimensions);
    }

    img.onload = () => done({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => done(null);
    img.src = url;
  });
}

/**
 * Refuses, before it is uploaded, a file that browsers can't show as an image:
 * a renamed document, or an iPhone HEIC photo (which only Safari can open).
 * Does nothing outside a browser.
 */
export async function assertShowableImage(file: File): Promise<void> {
  if (typeof window === "undefined" || file.size === 0) return;
  const heic = /^image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
  const decodes = !heic && (await createImageBitmap(file).then(
    (bitmap) => (bitmap.close(), true),
    // SVG (and anything createImageBitmap won't take) is tried as an <img>.
    async () => (await readViaElement(file)) !== null
  ));
  if (!decodes) {
    throw new CmsError("validation", `“${file.name}” can’t be shown as an image. This often happens with iPhone HEIC photos and renamed files. Save it as a JPEG or PNG and try again.`);
  }
}
