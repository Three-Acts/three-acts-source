import type { ApiFetch } from "@three-acts/sdk/auth";
import { PRIVATE_MEDIA_MAX_BYTES, privateMediaPaths, type PrivateAsset, type PrivateAssetDownload, type PrivateAssetPage, type PrivateAssetUpload } from "@three-acts/sdk/cms";
import { readFileAsBase64 } from "../lib/read-file";

/** Uses the same live editor token and workspace/site as the current Source connection. */
export function createPrivateMediaClient(apiFetch: ApiFetch) {
  return {
    async available(signal: AbortSignal): Promise<boolean> {
      const response = await apiFetch<PrivateAssetPage>(privateMediaPaths.availability(), { signal });
      return response.available;
    },
    list(cursor: string | undefined, signal: AbortSignal) {
      return apiFetch<PrivateAssetPage>(privateMediaPaths.list(cursor), { signal });
    },
    async upload(file: File, signal: AbortSignal) {
      if (file.size < 1 || file.size > PRIVATE_MEDIA_MAX_BYTES) throw new Error("Choose a file between 1 byte and 3 MiB.");
      const data = await readFileAsBase64(file);
      signal.throwIfAborted();
      const body: PrivateAssetUpload = { name: file.name, size: file.size, data };
      return apiFetch<PrivateAsset>(privateMediaPaths.list(), { method: "POST", body: JSON.stringify(body), signal });
    },
    getDownload(id: string, signal: AbortSignal) {
      return apiFetch<PrivateAssetDownload>(privateMediaPaths.asset(id), { signal });
    },
    remove(id: string, signal: AbortSignal) {
      return apiFetch<{ deleted: true }>(privateMediaPaths.asset(id), { method: "DELETE", signal });
    }
  };
}

export type PrivateMediaClient = ReturnType<typeof createPrivateMediaClient>;

/** Open an attachment only for the time of the browser download. */
export function savePrivateDownload(file: PrivateAssetDownload) {
  const link = document.createElement("a");
  link.download = file.name;
  link.rel = "noreferrer";
  if (file.mode === "link") {
    const url = new URL(file.url);
    if (url.protocol !== "https:" || !/^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(url.hostname) ||
      url.username || url.password || url.port) {
      throw new Error("Could not open the private file.");
    }
    link.href = url.href;
  } else {
    const bytes = Uint8Array.from(atob(file.data), (byte) => byte.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
    link.href = url;
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  link.click();
}
