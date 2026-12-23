import { useEffect, useRef, useState } from "react";
import { describeServiceError } from "../../cms/errors";
import { DownloadIcon, FileIcon, TrashIcon, UploadIcon } from "@phosphor-icons/react";
import { type PrivateAsset, type PrivateAssetPage } from "@three-acts/sdk/cms";
import { type PrivateMediaClient, savePrivateDownload } from "../../cms/private-media-client";
import { sessionStore } from "../../auth/session-store";
import { Button, ConfirmDialog, ScrollArea, useToast } from "../atoms";
import * as Toolbar from "../workspace/toolbar";
import { formatBytes } from "./asset-files";

type AvailablePage = Extract<PrivateAssetPage, { available: true }>;

export function PrivateAssetsView({ client }: { client: PrivateMediaClient }) {
  const toast = useToast();
  const [page, setPage] = useState<AvailablePage | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [fileToDelete, setFileToDelete] = useState<PrivateAsset | null>(null);
  const lifetime = useRef<AbortController>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const downloadTrigger = useRef<HTMLButtonElement | null>(null);

  function replacePage(result: PrivateAssetPage) {
    if (!result.available) throw new Error("Private files are unavailable for this website.");
    setPage(result);
  }

  function showProblem(error: unknown) {
    setProblem(describeServiceError(error));
  }

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    client.list(undefined, controller.signal).then((result) => {
      if (!controller.signal.aborted) replacePage(result);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) showProblem(error);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [client]);

  async function perform(action: (signal: AbortSignal) => Promise<void>) {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || busy) return;
    setProblem(undefined);
    setBusy(true);
    try {
      await action(signal);
    } catch (error) {
      if (!signal.aborted) showProblem(error);
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function refresh(signal: AbortSignal) {
    const result = await client.list(undefined, signal);
    if (!signal.aborted) replacePage(result);
  }

  function upload(file: File) {
    void perform(async (signal) => {
      await client.upload(file, signal);
      await refresh(signal);
      if (!signal.aborted) toast.push({ tone: "success", title: "Private file uploaded" });
    });
  }

  useEffect(() => {
    if (busy) return;
    const trigger = downloadTrigger.current;
    downloadTrigger.current = null;
    // Disabling a focused native button sends focus back to the document.
    // Leave a deliberate move to another control alone.
    if (trigger?.isConnected && document.activeElement === document.body) trigger.focus({ preventScroll: true });
  }, [busy]);

  function download(id: string, trigger: HTMLButtonElement) {
    if (document.activeElement === trigger) downloadTrigger.current = trigger;
    const token = sessionStore.getToken();
    void perform(async (signal) => {
      const file = await client.getDownload(id, signal);
      if (!signal.aborted && token && sessionStore.getToken() === token) savePrivateDownload(file);
    });
  }

  function remove(asset: PrivateAsset) {
    void perform(async (signal) => {
      await client.remove(asset.id, signal);
      await refresh(signal);
      if (!signal.aborted) toast.push({ tone: "success", title: "Private file deleted" });
    });
  }

  function loadMore() {
    const cursor = page?.nextCursor;
    if (!cursor) return;
    void perform(async (signal) => {
      const response = await client.list(cursor, signal);
      if (!response.available) throw new Error("Private files are unavailable for this website.");
      if (signal.aborted) return;
      setPage((current) => ({
        ...response,
        assets: [...(current?.assets ?? []), ...response.assets]
      }));
    });
  }

  const disabled = busy || loading;
  return (
    <section aria-label="Private files" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <Toolbar.Root kind="assets" title="Private files">
        <Toolbar.Title />
        <Toolbar.Actions>
          <Button disabled={disabled} onClick={() => fileInput.current?.click()} variant="primary">
            <UploadIcon aria-hidden="true" size={13} />
            Upload file
          </Button>
        </Toolbar.Actions>
      </Toolbar.Root>

      <input hidden ref={fileInput} type="file" onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) upload(file);
      }} />

      <div className="border-b border-cms-line px-4 py-3 text-ui text-cms-muted">
        {page && (page.downloadAccess === "editors"
          ? "Signed-in editors with access to this site can download these files."
          : "Only site administrators can download these files.")} Maximum 3 MiB per file.
      </div>

      {problem ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <p className="m-0 text-ui text-cms-text" role="alert">{problem}</p>
          <Button disabled={disabled} onClick={() => void perform(refresh)}>Refresh files</Button>
        </div>
      ) : null}

      {loading ? <p role="status" className="px-4 py-2 text-ui text-cms-muted">Loading private files…</p> : null}
      {!loading && page?.assets.length === 0 ? <p className="px-4 py-2 text-ui text-cms-muted">No private files yet.</p> : null}

      {page && page.assets.length > 0 ? (
        <ScrollArea className="min-h-0 flex-1">
          <ul className="m-0 list-none p-0" aria-label="Private files on this site">
            {page.assets.map((asset) => (
              <li className="flex flex-wrap items-center gap-2 border-b border-cms-line px-4 py-3" key={asset.id}>
                <FileIcon aria-hidden="true" className="shrink-0 text-cms-muted" size={16} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-ui text-cms-text" title={asset.name}>{asset.name}</div>
                  <div className="text-ui text-cms-muted">{formatBytes(asset.size)}</div>
                </div>
                <Button aria-label={`Download ${asset.name}`} disabled={disabled} onClick={(event) => download(asset.id, event.currentTarget)}>
                  <DownloadIcon aria-hidden="true" size={13} />
                  Download
                </Button>
                <Button aria-label={`Delete ${asset.name}`} disabled={disabled} onClick={() => setFileToDelete(asset)} variant="danger-subtle">
                  <TrashIcon aria-hidden="true" size={13} />
                  Delete
                </Button>
              </li>
            ))}
          </ul>
          {page.nextCursor ? <div className="p-4"><Button disabled={disabled} onClick={loadMore}>Load more files</Button></div> : null}
        </ScrollArea>
      ) : null}

      {fileToDelete ? (
        <ConfirmDialog
          open
          title="Delete private file?"
          description={`“${fileToDelete.name}” will be removed from this website’s private files.`}
          onConfirm={() => remove(fileToDelete)}
          onOpenChange={(open) => { if (!open) setFileToDelete(null); }}
        />
      ) : null}
    </section>
  );
}
