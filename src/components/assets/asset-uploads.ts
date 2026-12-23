import type { CmsBackend, CmsRecord } from "../../cms/types";
import { assertShowableImage, getImageDimensions } from "../../lib/image-dimensions";
import { mediaTypeOf } from "./asset-files";

// Keep retries within the API's 24-hour hold, allowing time to commit.
const RETRY_WINDOW_MS = 23 * 60 * 60_000;

/** One selection owns one receipt, even if a subsequent record write fails. */
export function prepareLibraryFile({ data, storage }: Pick<CmsBackend, "data" | "storage">, collection: string, file: File) {
  let receipt: CmsRecord["values"] | undefined;
  let started = 0;
  async function prepare() {
    if (receipt && Date.now() - started < RETRY_WINDOW_MS) return receipt;
    started = Date.now();
    if (file.type.startsWith("image/")) await assertShowableImage(file);
    const [result, dimensions] = await Promise.all([
      storage.uploadAsset(collection, "file", file), getImageDimensions(file)
    ]);
    receipt = {
      assetName: file.name,
      file: result.url,
      fileType: mediaTypeOf(file.type, file.name),
      fileSize: result.size,
      width: dimensions?.width ?? 0,
      height: dimensions?.height ?? 0,
      uploadedAt: new Date().toISOString()
    };
    return receipt;
  }

  async function create() {
    // The reply may have been lost. The API also guards overlapping creates
    // with the uploaded object's UUID, even if this read preceded the commit.
    if (receipt) {
      const { records } = await data.listRecords(collection);
      const saved = records.find((record) => record.values.file === receipt?.file);
      if (saved) return saved;
    }
    return data.createRecord(collection, { ...await prepare(), altText: "", license: "owned", sensitive: false });
  }

  return { prepare, create };
}
