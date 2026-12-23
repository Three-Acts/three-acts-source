import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent, type ReactNode } from "react";
import { ArrowSquareOutIcon, ArrowsClockwiseIcon, CopyIcon, DownloadIcon, FileIcon, FileTextIcon, FilmStripIcon, ImageIcon, UploadIcon, XIcon } from "@phosphor-icons/react";
import { ApiRequestError } from "@three-acts/sdk";
import { cn } from "../../lib/class-names";
import { plural } from "../../lib/plural";
import { useCmsConnection } from "../../cms/backend-context";
import { canRetry, describeCmsError, describeUploadError } from "../../cms/errors";
import { createPrivateMediaClient } from "../../cms/private-media-client";
import { assetFileUrls } from "../../cms/types";
import type { CmsCollectionSummary, CmsRecord } from "../../cms/types";
import { assetEdits, type AssetEdit } from "./asset-edits";
import { prepareLibraryFile } from "./asset-uploads";
import { onLibraryUpload, reportFromClosedSite, trackLibraryUpload, uploadScreen } from "./library-uploads";
import { Bar, BareIconButton, Button, Checkbox, ConfirmDialog, DetailList, DetailRow, focusRing, FormField, iconButtonVariants, Input, NavItem, ScrollArea, Section, Select, Tooltip, useToast } from "../atoms";
import { Toggle } from "../atoms/editor";
import * as SitePanel from "../site/site-panel";
import * as Toolbar from "../workspace/toolbar";
import { RecordResultCount, ViewOptions, type ViewOption } from "../workspace/record-filters";
import {
  ACCEPTED_ASSET_SUMMARY,
  ACCEPTED_ASSET_TYPES,
  assetFileProblem,
  assetKindOf,
  assetMeta,
  detailsMeta,
  formatBytes,
  isAcceptedAssetFile,
  mediaTypeOf,
  toAsset,
  typeLabel,
  viewAssets,
  type Asset,
  type AssetFilter,
  type AssetKind,
  type AssetSort
} from "./asset-files";
import { copyText } from "../../lib/copy-text";
import { AssetUsage, type OpenAssetUse } from "./asset-usage";
import { describeUses } from "./asset-uses";
import { PrivateAssetsView } from "./private-assets-view";
import { useAssetUses } from "./use-asset-uses";

const KINDS: Array<{ id: AssetKind | "all"; label: string; title: string }> = [
  { id: "all", label: "All assets", title: "All assets" },
  { id: "image", label: "Images", title: "Images" },
  { id: "video", label: "Videos", title: "Videos" },
  { id: "document", label: "Documents", title: "Documents" }
];

const filterOptions: Array<ViewOption<AssetFilter>> = [
  { label: "All assets", value: "all" },
  { label: "Missing alt text", value: "missing-alt", description: "Images screen readers can’t describe." },
  { label: "Sensitive", value: "sensitive", description: "Blurred until someone clicks them." }
];

const sortOptions: Array<ViewOption<AssetSort>> = [
  { label: "Newest first", value: "uploaded-desc" },
  { label: "Oldest first", value: "uploaded-asc" },
  { label: "Name A–Z", value: "name-asc" },
  { label: "Largest first", value: "size-desc" }
];

/** A file on its way in: a card in the grid until it's an asset, or until a failed one is retried or let go. */
type PendingUpload = {
  key: string;
  file: File;
  failed: boolean;
  create: () => Promise<CmsRecord>;
  retry?: { label: string; onClick: () => void };
};

/**
 * The site's files: the Assets panel (kinds with counts), the grid with
 * search, filter and sort, Select for bulk download and delete, uploads by
 * button or drop, and the open asset's details beside the grid.
 */
export function AssetsView({ collection, initialRecordId, onOpenRecord }: { collection: CmsCollectionSummary; initialRecordId?: string; onOpenRecord: OpenAssetUse }) {
  const { apiFetch, backend, site } = useCmsConnection();
  const { data } = backend;
  const edits = useMemo(() => assetEdits(data, collection.id), [data, collection.id]);
  const changes = useSyncExternalStore(edits.subscribe, edits.snapshot, edits.snapshot);
  const toast = useToast();
  const privateClient = useMemo(() => backend.name === "rest" ? createPrivateMediaClient(apiFetch) : null, [apiFetch, backend.name]);
  const [showPrivate, setShowPrivate] = useState(false);
  const [privateAvailable, setPrivateAvailable] = useState(false);
  const [records, setRecords] = useState<CmsRecord[] | null>(null);
  const [loadError, setLoadError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [kind, setKind] = useState<AssetKind | "all">("all");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<AssetFilter>("all");
  const [sort, setSort] = useState<AssetSort>("uploaded-desc");
  const [openId, setOpenId] = useState<string | null>(initialRecordId ?? null);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const selectionNotice = useRef<string | null>(null);
  const selectionVersion = useRef(0);
  const [pending, setPending] = useState<PendingUpload[]>([]);
  const [dragging, setDragging] = useState(false);
  const [deleting, setDeleting] = useState<Asset[] | null>(null);
  const [removing, setRemoving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);

  // Files that arrived while this view was open, including ones an earlier visit started.
  const arrived = useRef(new Map<string, CmsRecord>());
  useEffect(() => onLibraryUpload<CmsRecord>(data, (record) => {
    arrived.current.set(record.id, record);
    setRecords((current) => current && [record, ...current.filter(({ id }) => id !== record.id)]);
  }), [data]);

  useEffect(() => {
    let active = true;
    data.listRecords(collection.id)
      .then(({ records: loaded }) => {
        if (!active) return;
        // A list read before a file landed doesn't have it yet.
        const listed = new Set(loaded.map(({ id }) => id));
        const all = [...[...arrived.current.values()].filter(({ id }) => !listed.has(id)).reverse(), ...loaded];
        edits.refresh(all);
        setRecords(all);
      })
      .catch((error: unknown) => {
        if (active) setLoadError(describeCmsError(error));
      });
    return () => { active = false; };
  }, [attempt, collection.id, data, edits]);

  useEffect(() => {
    if (!privateClient) return;
    const controller = new AbortController();
    void privateClient.available(controller.signal).then((available) => {
      if (!controller.signal.aborted) setPrivateAvailable(available);
    }).catch((error: unknown) => {
      // A configured integration can explain its error in the private view.
      if (!controller.signal.aborted && error instanceof ApiRequestError && error.code === "private_media_unconfigured") {
        setPrivateAvailable(true);
      }
    });
    return () => controller.abort();
  }, [privateClient]);

  const assets = useMemo(() => (records ?? []).map((record) => toAsset(changes.get(record.id)?.record ?? record)), [records, changes]);
  const counts = useMemo(() => {
    const byKind = { all: assets.length, image: 0, video: 0, document: 0 };
    for (const asset of assets) byKind[asset.kind] += 1;
    return byKind;
  }, [assets]);
  const shown = useMemo(() => viewAssets(assets, { filter, kind, query, sort }), [assets, filter, kind, query, sort]);
  const total = counts[kind];
  const pendingEdit = openId ? changes.get(openId) : undefined;
  const open = assets.find((asset) => asset.id === openId)
    ?? (pendingEdit && pendingEdit.status !== "saved" ? toAsset(pendingEdit.record) : null);
  const title = KINDS.find((entry) => entry.id === kind)?.title ?? "All assets";
  // Files on their way in follow the view too: the panel's kind and the search. A filter hides them (they have no alt text or flags yet).
  const shownPending = pending.filter(({ file }) =>
    filter === "all"
    && (kind === "all" || assetKindOf(mediaTypeOf(file.type, file.name)) === kind)
    && (!query.trim() || file.name.toLowerCase().includes(query.trim().toLowerCase()))
  );

  // --- Uploads -------------------------------------------------------------

  async function upload(files: File[]) {
    const refused = files.filter((file) => !isAcceptedAssetFile(file));
    const accepted = files.filter(isAcceptedAssetFile);
    if (refused.length > 0) {
      const names = refused.length === 1 ? `${refused[0].name} wasn’t` : `${refused[0].name} and ${plural(refused.length - 1, "other")} weren’t`;
      toast.push({ tone: "warning", emphasis: "tinted", title: "That file type isn’t accepted here.", description: `${names} uploaded. Use ${ACCEPTED_ASSET_SUMMARY}.`, duration: 8000 });
    }
    const unsendable = accepted.flatMap((file) => assetFileProblem(file) ?? []);
    if (unsendable.length > 0) {
      toast.push({ tone: "warning", emphasis: "tinted", title: unsendable.length === 1 ? "That file wasn’t uploaded." : `${unsendable.length} files weren’t uploaded.`, description: unsendable.join(" "), duration: 8000 });
    }
    const sendable = accepted.filter((file) => !assetFileProblem(file));
    if (sendable.length === 0) return;

    await send(sendable.map((file) => ({
      key: crypto.randomUUID(), file, failed: false, create: prepareLibraryFile(backend, collection.id, file).create
    })));
  }

  async function send(batch: PendingUpload[]) {
    const sender = uploadScreen();
    setPending((current) => [...batch, ...current]);
    const progress = (done: number) => ({
      tone: "loading" as const,
      title: `Uploading ${plural(batch.length, "file")}…`,
      description: `${done} of ${batch.length} done. You can keep working.`
    });
    const toastId = toast.push(progress(0));
    let done = 0;
    const failures: Array<{ upload: PendingUpload; error: unknown }> = [];

    await Promise.all(batch.map(async (item) => {
      try {
        // The open view adds the record (onLibraryUpload), even if it isn't this one.
        await trackLibraryUpload(data, item.create);
        setPending((current) => current.filter(({ key }) => key !== item.key));
      } catch (error) {
        failures.push({ upload: item, error });
        setPending((current) => current.map((entry) => (entry.key === item.key ? { ...entry, failed: true } : entry)));
      } finally {
        done += 1;
        toast.update(toastId, progress(done));
      }
    }));

    if (failures.length === 0) {
      toast.update(toastId, { tone: "success", title: batch.length === 1 ? `${batch[0].file.name} uploaded` : `${plural(batch.length, "file")} uploaded`, duration: 4000 });
      return;
    }
    const uploaded = batch.length - failures.length;
    const failedNames = failures.length === 1 ? failures[0].upload.file.name : plural(failures.length, "file");
    const siteName = site?.name ?? "the other site";
    if (reportFromClosedSite(sender, {
      title: `${failedNames} didn’t upload to ${siteName}`,
      description: describeUploadError(failures[0].error),
      elsewhere: `Open ${siteName} to upload ${failures.length === 1 ? "it" : "them"} again.`
    })) return;
    const retryable = failures.filter(({ error }) => canRetry(error));
    const retryKeys = new Set(retryable.map(({ upload: item }) => item.key));
    const failedKeys = new Set(failures.map(({ upload: item }) => item.key));
    const letGo = () => setPending((current) => current.filter(({ key }) => !failedKeys.has(key)));
    let retried = false;
    const retry = {
      label: retryable.length === 1 ? "Try again" : `Retry ${plural(retryable.length, "file")}`,
      onClick: () => {
        if (retried) return;
        retried = true;
        toast.dismiss(toastId);
        // Refused files can't be sent again, so their cards go.
        letGo();
        void send(retryable.map(({ upload: item }) => ({ ...item, key: crypto.randomUUID(), failed: false })));
      }
    };
    // Keep a keyboard path next to the file, independent of toast focus.
    setPending((current) => current.map((item) => retryKeys.has(item.key) ? { ...item, retry } : item));
    toast.update(toastId, {
      tone: "error",
      emphasis: "tinted",
      title: `${failedNames} didn’t upload`,
      description: `${describeUploadError(failures[0].error)}${uploaded > 0 ? ` The other ${plural(uploaded, "file")} ${uploaded === 1 ? "is" : "are"} uploaded.` : ""}`,
      actions: retryable.length ? [retry] : undefined,
      onClose: letGo
    });
  }

  function chooseFiles() {
    fileInput.current?.click();
  }

  // Counting enters and leaves keeps the drop zone up while the pointer crosses the cards.
  const dropHandlers = {
    onDragEnter: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      dragDepth.current += 1;
      setDragging(true);
    },
    onDragOver: (event: DragEvent) => {
      if (event.dataTransfer.types.includes("Files")) event.preventDefault();
    },
    onDragLeave: () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragging(false);
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      if (records === null) return;
      void upload([...event.dataTransfer.files]);
    }
  };

  // --- Details, selection, delete --------------------------------------------

  // The server confirms whether this site's build can follow replacements.
  function replace(asset: Asset, file: File, usedIn: number) {
    if (!isAcceptedAssetFile(file)) {
      toast.push({ tone: "warning", emphasis: "tinted", title: "That file type isn’t accepted here.", description: `${file.name} wasn’t uploaded. Use ${ACCEPTED_ASSET_SUMMARY}.`, duration: 8000 });
      return;
    }
    const problem = assetFileProblem(file);
    if (problem) {
      toast.push({ tone: "warning", emphasis: "tinted", title: "That file wasn’t uploaded.", description: problem, duration: 8000 });
      return;
    }
    void edits.save(asset.record, {}, {
      prepare: prepareLibraryFile(backend, collection.id, file).prepare,
      onSaved: saved => toast.push({
        tone: "success",
        title: `Replaced with ${file.name}`,
        description: saved.publishStatus === "queued_to_publish"
          ? "Image replacement queued. Publish to update the website."
          : usedIn > 0 ? `The old file is still used in ${plural(usedIn, "place")}. Choose the replacement in the affected records to update them.` : undefined,
        duration: usedIn > 0 || saved.publishStatus === "queued_to_publish" ? 8000 : 4000
      })
    });
  }

  function clearSelectionNotice() {
    selectionVersion.current += 1;
    if (selectionNotice.current) toast.dismiss(selectionNotice.current);
    selectionNotice.current = null;
  }

  function toggleSelected(id: string) {
    if (removing) return;
    clearSelectionNotice();
    setSelected((current) => {
      const next = new Set(current ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function confirmDelete(targets: Asset[]) {
    if (removing) return;
    clearSelectionNotice();
    const version = selectionVersion.current;
    setRemoving(true);
    // Every delete rechecks the site's references. Limit concurrent scans.
    const results: PromiseSettledResult<void>[] = [];
    for (let index = 0; index < targets.length; index += 4) {
      const batch = targets.slice(index, index + 4);
      results.push(...await Promise.allSettled(batch.map(asset => data.deleteRecord(collection.id, asset.id))));
    }
    const deleted = new Set(targets.filter((_, index) => results[index].status === "fulfilled").map(({ id }) => id));
    edits.forget(deleted);
    for (const id of deleted) arrived.current.delete(id);
    setRecords((current) => current?.filter(({ id }) => !deleted.has(id)) ?? current);
    setOpenId((current) => current && deleted.has(current) ? null : current);
    const failed = targets.filter(({ id }) => !deleted.has(id));
    setSelected((current) => current !== selected ? current : current && failed.length
      ? new Set(failed.map(({ id }) => id))
      : null);
    setRemoving(false);
    if (!failed.length) {
      toast.push({
        tone: "success",
        title: deleted.size === 1 ? `Deleted ${targets[0].name}` : `Deleted ${plural(deleted.size, "asset")}`,
        // The API keeps the stored files until the next publish is live (collectDeletedFiles).
        description: "Unused files are removed after the next publish goes live.",
        duration: 4000
      });
    } else {
      const firstError = results.find((result): result is PromiseRejectedResult => result.status === "rejected")?.reason;
      const stillSelected = selected && selectionVersion.current === version;
      const notice = toast.push({
        tone: "error",
        emphasis: "tinted",
        title: failed.length === 1 ? `${failed[0].name} wasn’t deleted` : `${plural(failed.length, "asset")} weren’t deleted`,
        description: `${stillSelected ? "Still selected. " : ""}${describeCmsError(firstError)}`
      });
      if (stillSelected) selectionNotice.current = notice;
    }
  }

  const selectedAssets = selected ? shown.filter(({ id }) => selected.has(id)) : [];
  const unresolved = [...changes.values()].find(({ status, record }) => (status === "failed" || status === "conflict") && (selected || record.id !== openId));
  const busy = (id: string) => changes.has(id) && changes.get(id)?.status !== "saved";
  const selectedPending = selectedAssets.some(({ id }) => busy(id));

  async function discard(id: string) {
    if (await edits.discard(id) !== "removed") return;
    setRecords((current) => current?.filter((record) => record.id !== id) ?? current);
    setOpenId((current) => current === id ? null : current);
    toast.push({ tone: "info", title: "This asset was removed from the library", duration: 5000 });
  }

  function switchKind(next: AssetKind | "all" | "private") {
    if (next === kind && !showPrivate) return;
    clearSelectionNotice();
    if (selectedAssets.length) selectionNotice.current = toast.push({ tone: "info", title: "Selection cleared", duration: 3500 });
    setSelected(selected && next !== "private" ? new Set() : null);
    setOpenId(null);
    setShowPrivate(next === "private");
    if (next !== "private") setKind(next);
  }

  let body: ReactNode;
  if (loadError) {
    body = <CenteredMessage action={<Button onClick={() => { setLoadError(undefined); setAttempt((value) => value + 1); }}>Try again</Button>} description={loadError} title="Assets didn’t load" />;
  } else if (records === null) {
    body = <CenteredMessage title="Loading assets…" />;
  } else if (dragging) {
    body = <DropZone onBrowse={chooseFiles} />;
  } else if (assets.length === 0 && pending.length === 0) {
    body = <CenteredMessage description="Upload images, videos and documents here to reuse them in compatible fields on this site." title="No assets yet" />;
  } else if (shown.length === 0 && shownPending.length === 0) {
    body = query.trim()
      ? (
        <CenteredMessage
          action={<Button onClick={() => setQuery("")}>Clear search</Button>}
          description={`Try another name, or clear the search to see all ${plural(total, "asset")}.`}
          title={`No assets match “${query.trim()}”`}
        />
      )
      : <CenteredMessage description="Nothing here matches the filter." title={`No ${title.toLowerCase()}`} />;
  } else {
    body = (
      <ScrollArea className="min-h-0 flex-1">
        <ul aria-label={title} className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-2 p-4">
          {selected ? null : shownPending.map((item) => <PendingCard item={item} key={item.key} />)}
          {shown.map((asset) => (
            <li className="group/asset relative" data-asset-id={asset.id} key={asset.id}>
              <AssetCard
                asset={asset}
                current={!selected && asset.id === openId}
                onActivate={() => (selected ? toggleSelected(asset.id) : setOpenId(asset.id === openId ? null : asset.id))}
                selected={selected ? selected.has(asset.id) : undefined}
              />
              {/* A pointer shortcut into Select mode; the toolbar's Select is the keyboard path. */}
              <Checkbox
                ariaLabel={`Select ${asset.name}`}
                checked={selected?.has(asset.id) ?? false}
                className={cn("absolute left-2 top-2", selected?.has(asset.id) ? null : "opacity-0 group-hover/asset:opacity-100 pointer-coarse:hidden")}
                onChange={() => toggleSelected(asset.id)}
                tabIndex={-1}
              />
            </li>
          ))}
        </ul>
      </ScrollArea>
    );
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <SitePanel.Root title="Assets">
        <SitePanel.List>
          {KINDS.map((entry) => (
            <NavItem active={!showPrivate && kind === entry.id} count={records ? counts[entry.id] : undefined} key={entry.id} onSelect={() => switchKind(entry.id)}>
              {entry.label}
            </NavItem>
          ))}
          {privateAvailable ? <NavItem active={showPrivate} onSelect={() => switchKind("private")}>Private files</NavItem> : null}
        </SitePanel.List>
      </SitePanel.Root>

      {showPrivate && privateClient ? <PrivateAssetsView client={privateClient} /> : <>
      <section aria-label={title} className="relative flex min-h-0 min-w-0 flex-1 flex-col" {...dropHandlers}>
        <Toolbar.Root kind="assets" title={title}>
          {selected ? (
            <>
              <Toolbar.SelectionTitle count={selectedAssets.length} />
              <Toolbar.Actions>
                <Button disabled={selectedAssets.length === 0} onClick={() => selectedAssets.forEach(download)}>
                  <DownloadIcon aria-hidden="true" size={13} />
                  Download
                </Button>
                <Toolbar.DeleteSelected disabled={removing || !selectedAssets.length || selectedPending} onClick={() => setDeleting(selectedAssets)} />
                <Toolbar.CancelSelection onClick={() => { clearSelectionNotice(); setSelected(null); }} />
              </Toolbar.Actions>
            </>
          ) : (
            <>
              <Toolbar.Title>{title}</Toolbar.Title>
              <Toolbar.Actions>
                <Toolbar.Search aria-label="Search assets" onChange={setQuery} placeholder="Search assets…" value={query} />
                <ViewOptions<AssetFilter, AssetSort>
                  filter={{ label: "Show", options: filterOptions, value: filter, defaultValue: "all", onChange: setFilter }}
                  sort={{ label: "Sort by", options: sortOptions, value: sort, defaultValue: "uploaded-desc", onChange: setSort }}
                />
                <Toolbar.StartSelection disabled={shown.length === 0 || removing} onClick={() => setSelected(new Set())} />
                <Button disabled={records === null} onClick={chooseFiles} variant="primary">
                  <UploadIcon aria-hidden="true" size={13} />
                  Upload
                </Button>
              </Toolbar.Actions>
            </>
          )}
        </Toolbar.Root>
        {unresolved && !selected ? (
          <div className="flex items-center justify-between gap-2 border-b border-cms-line px-4 py-2 text-ui">
            <span className="truncate text-cms-danger" role="alert">Unsaved changes to {toAsset(unresolved.record).name}</span>
            <Button onClick={() => setOpenId(unresolved.record.id)}>Review changes</Button>
          </div>
        ) : null}
        <input
          accept={ACCEPTED_ASSET_TYPES}
          className="sr-only"
          hidden
          multiple
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = "";
            void upload(files);
          }}
          ref={fileInput}
          tabIndex={-1}
          type="file"
        />
        {body}
        <footer className="flex h-9 shrink-0 items-center border-t border-cms-line px-3">
          {records === null
            ? null
            : selected
              ? <span className="truncate text-ui tabular-nums text-cms-muted" role="status">
                  {removing ? "Deleting…" : `${selectedAssets.length} of ${shown.length} selected`}
                  {selectedPending ? " · Finish saving these files before deleting." : null}
                </span>
              : <RecordResultCount count={shown.length} noun="asset" total={total} />}
        </footer>
      </section>

      {open && !selected ? (
        <AssetDetails
          asset={open}
          edit={changes.get(open.id)}
          key={open.id}
          onClose={() => {
            const tile = document.querySelector<HTMLElement>(`[data-asset-id="${CSS.escape(open.id)}"] button`);
            setOpenId(null);
            requestAnimationFrame(() => tile?.focus());
          }}
          onDelete={() => setDeleting([open])}
          onDiscard={() => void discard(open.id)}
          onOpenRecord={onOpenRecord}
          onReplace={(file, usedIn) => replace(open, file, usedIn)}
          onRetry={() => void edits.retry(open.id)}
          onSave={(values) => void edits.save(open.record, values)}
          removing={removing}
        />
      ) : null}

      {deleting ? (
        <DeleteAssets
          assets={deleting}
          onClose={() => setDeleting(null)}
          onConfirm={() => void confirmDelete(deleting)}
        />
      ) : null}
      </>}
    </div>
  );
}

function download(asset: Asset) {
  const link = document.createElement("a");
  link.href = asset.url;
  link.download = asset.name;
  link.rel = "noreferrer";
  link.target = "_blank";
  link.click();
}

function KindIcon({ kind, mediaType, size = 16 }: { kind: AssetKind; mediaType: string; size?: number }) {
  if (kind === "image") return <ImageIcon aria-hidden="true" size={size} />;
  if (kind === "video") return <FilmStripIcon aria-hidden="true" size={size} />;
  if (mediaType === "text/csv") return <FileIcon aria-hidden="true" size={size} />;
  return <FileTextIcon aria-hidden="true" size={size} />;
}

/** The file itself when it's an image that loads; its kind's icon otherwise. Sensitive images stay blurred. */
function Thumbnail({ asset, className }: { asset: Asset; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={cn("grid place-items-center overflow-hidden bg-cms-raised text-cms-muted", className)}>
      {asset.kind === "image" && asset.url && !failed ? (
        <img alt="" className={cn("size-full object-cover", asset.sensitive && "blur-md")} decoding="async" loading="lazy" onError={() => setFailed(true)} src={asset.url} />
      ) : (
        <KindIcon kind={asset.kind} mediaType={asset.mediaType} />
      )}
    </div>
  );
}

const cardClass = "group relative grid w-full overflow-hidden rounded-cms-lg border bg-cms-surface text-left transition-colors";

function AssetCard({ asset, current, onActivate, selected }: { asset: Asset; current: boolean; onActivate: () => void; selected: boolean | undefined }) {
  const selecting = selected !== undefined;
  return (
    <button
      aria-current={current ? "true" : undefined}
      aria-pressed={selecting ? selected : undefined}
      className={cn(cardClass, current || selected ? "border-cms-accent" : "border-cms-line-strong hover:border-cms-track", focusRing)}
      onClick={onActivate}
      type="button"
    >
      <Thumbnail asset={asset} className="h-28 border-b border-cms-line" key={asset.url} />
      <span className="grid min-w-0 gap-0.5 px-3 py-2">
        <span className="truncate text-ui text-cms-text">{asset.name}</span>
        <span className="truncate text-micro text-cms-subtle">{assetMeta(asset) || " "}</span>
      </span>
    </button>
  );
}

function PendingCard({ item }: { item: PendingUpload }) {
  const kind = assetKindOf(mediaTypeOf(item.file.type, item.file.name));
  return (
    <li>
      <div className={cn(cardClass, item.failed ? "border-cms-danger" : "border-cms-line-strong")}>
        <div className="grid h-28 place-items-center border-b border-cms-line bg-cms-raised text-cms-subtle">
          {item.retry
            ? <Button aria-label={`${item.retry.label} · ${item.file.name}`} onClick={item.retry.onClick}>{item.retry.label}</Button>
            : <KindIcon kind={kind} mediaType={item.file.type} />}
        </div>
        <span className="grid min-w-0 gap-0.5 px-3 py-2">
          <span className="truncate text-ui text-cms-muted">{item.file.name}</span>
          <span className={cn("truncate text-micro", item.failed ? "text-cms-danger" : "text-cms-subtle")} role="status">{item.failed ? "Upload failed" : "Uploading…"}</span>
        </span>
      </div>
    </li>
  );
}

function CenteredMessage({ action, description, title }: { action?: ReactNode; description?: string; title: string }) {
  return (
    <div className="grid min-h-0 flex-1 place-items-center p-8 text-center">
      <div className="grid max-w-90 justify-items-center gap-1.5">
        <p className={cn("m-0 text-ui", description ? "font-medium text-cms-text" : "text-cms-subtle")}>{title}</p>
        {description ? <p className="m-0 text-ui leading-5 text-cms-subtle">{description}</p> : null}
        {action ? <div className="mt-2">{action}</div> : null}
      </div>
    </div>
  );
}

function DropZone({ onBrowse }: { onBrowse: () => void }) {
  return (
    <div className="flex min-h-0 flex-1 p-4">
      {/* The whole zone browses; the button inside is its keyboard stop and bubbles here. */}
      <div className="grid flex-1 cursor-pointer place-items-center rounded-cms-lg border border-dashed border-cms-accent bg-cms-raised text-center" onClick={onBrowse}>
        <div className="grid justify-items-center gap-1">
          <UploadIcon aria-hidden="true" className="mb-1 text-cms-muted" size={16} />
          <p className="m-0 text-ui font-medium text-cms-text">Drop files to upload to Assets</p>
          <p className="m-0 text-ui text-cms-subtle">or click to browse for a file</p>
          <Button className="mt-2" variant="ghost">
            <UploadIcon aria-hidden="true" size={13} />
            Browse files
          </Button>
        </div>
      </div>
    </div>
  );
}

const licenseOptions = [
  { label: "Owned", value: "owned" },
  { label: "Licensed", value: "licensed" },
  { label: "Creative Commons", value: "creative_commons" },
  { label: "Unknown", value: "unknown" }
];

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

type AssetDetailsProps = {
  asset: Asset;
  edit?: AssetEdit;
  removing: boolean;
  onClose: () => void;
  onDelete: () => void;
  onDiscard: () => void;
  onOpenRecord: OpenAssetUse;
  onReplace: (file: File, usedIn: number) => void;
  onRetry: () => void;
  onSave: (values: CmsRecord["values"]) => void;
};

function AssetDetails({ asset, onOpenRecord, edit, removing, onClose, onDelete, onDiscard, onReplace, onRetry, onSave }: AssetDetailsProps) {
  const toast = useToast();
  const replaceInput = useRef<HTMLInputElement>(null);
  const [alt, setAlt] = useState<string | null>(null);
  const locked = removing || edit?.status === "reloading";
  const { lookup, retry } = useAssetUses([asset]);
  const uses = lookup?.uses.filter(use => use.assetUrl === asset.url) ?? [];
  const replacingDisabled = locked || edit?.replacing || Boolean(edit?.message) || !lookup?.complete;
  const facts: Array<[string, string]> = [
    ["Type", typeLabel(asset)],
    ...(asset.width > 0 && asset.height > 0 ? [["Dimensions", `${asset.width} × ${asset.height}`] as [string, string]] : []),
    ...(asset.size > 0 ? [["Size", formatBytes(asset.size)] as [string, string]] : []),
    ["Uploaded", asset.uploadedAt ? dateFormat.format(new Date(asset.uploadedAt)) : "—"]
  ];

  function saveAlt() {
    if (alt !== null && alt !== asset.alt) onSave({ altText: alt });
    setAlt(null);
  }

  return (
    <aside aria-label={`${asset.name} details`} className="flex w-80 shrink-0 flex-col border-l border-cms-line-strong bg-cms-bg">
      <Bar
        end={
          <div className="flex items-center gap-0.5">
            <Tooltip content="Copy link">
              <BareIconButton
                aria-label="Copy link"
                onClick={() => {
                  const link = new URL(asset.url, window.location.href).toString();
                  void copyText(link).then((copied) => toast.push(copied
                    ? { tone: "success", title: "Link copied", duration: 2500 }
                    : { tone: "error", title: "Couldn’t copy the link", description: "Open the file in a new tab and copy its address." }));
                }}
              >
                <CopyIcon aria-hidden="true" size={13} />
              </BareIconButton>
            </Tooltip>
            <Tooltip content="Open in a new tab">
              {/* A link, not a button: it opens the file. Styled as the bare icon button beside it. */}
              <a aria-label="Open in a new tab" className={iconButtonVariants({ tone: "bare", size: "sm" })} href={asset.url} rel="noreferrer" target="_blank">
                <ArrowSquareOutIcon aria-hidden="true" size={13} />
              </a>
            </Tooltip>
            <Tooltip content="Close">
              <BareIconButton aria-label="Close details" onClick={onClose}>
                <XIcon aria-hidden="true" size={13} />
              </BareIconButton>
            </Tooltip>
          </div>
        }
        render={<header />}
        start={
          <div className="flex min-w-0 items-baseline gap-2">
            <h2 className="m-0 text-ui font-medium text-cms-text">Asset</h2>
            <span className="truncate text-micro text-cms-subtle" role="status">
              {edit?.status === "saving" ? edit.replacing ? "Replacing…" : "Saving…" : edit?.status === "reloading" ? "Reloading…" : edit?.status === "saved" ? "Saved" : ""}
            </span>
          </div>
        }
      />
      <ScrollArea className="min-h-0 flex-1" viewportClassName="p-3">
        {edit?.message ? (
          <div className="mb-3 grid gap-2 rounded-cms border border-cms-danger-line bg-cms-danger-surface p-2">
            <p className="m-0 text-ui leading-5 text-cms-text" role="alert">
              {edit.status === "conflict" ? null : edit.replacing ? "Couldn’t confirm the replacement. " : "Couldn’t confirm the save. "}{edit.message}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {edit.status === "failed" ? <Button onClick={onRetry}>Try again</Button> : null}
              <Button onClick={onDiscard} variant="ghost">Discard and reload</Button>
            </div>
          </div>
        ) : null}
        <Thumbnail asset={asset} className="aspect-4/3 rounded-cms-lg" key={asset.url} />
        <div className="mb-4 mt-3 grid gap-0.5">
          <p className="m-0 break-all text-ui font-medium text-cms-text">{asset.name}</p>
          <p className="m-0 text-micro text-cms-subtle">{detailsMeta(asset)}</p>
        </div>
        {asset.kind === "image" ? (
          <FormField description="Describe the image for screen readers." label="Alt text">
            <Input
              disabled={locked}
              onBlur={saveAlt}
              onKeyDown={(event) => {
                if (event.key === "Enter") saveAlt();
              }}
              onValueChange={setAlt}
              placeholder="What the image shows"
              value={alt ?? asset.alt}
            />
          </FormField>
        ) : null}
        <FormField label="License">
          <Select disabled={locked} onValueChange={(license) => onSave({ license })} options={licenseOptions} value={asset.license || "unknown"} />
        </FormField>
        <FormField description="Blurred until someone clicks it." inline label="Sensitive">
          <Toggle checked={asset.sensitive} disabled={locked} onChange={(sensitive) => onSave({ sensitive })} />
        </FormField>

        <Section className="mt-4" inset={false} level={3} title="File">
          <DetailList className="tabular-nums" layout="compact">
            {facts.map(([label, value]) => (
              <DetailRow key={label} label={label}>
                {value}
              </DetailRow>
            ))}
          </DetailList>
        </Section>

        <AssetUsage asset={asset} lookup={lookup} onOpen={onOpenRecord} retry={retry} />
      </ScrollArea>
      <Bar
        edge="top"
        end={<Toolbar.DeleteSelected disabled={locked || (edit && edit.status !== "saved")} onClick={onDelete} />}
        render={<footer />}
        start={
          <div className="flex items-center gap-1.5">
            <Button disabled={replacingDisabled} onClick={() => replaceInput.current?.click()}>
              <ArrowsClockwiseIcon aria-hidden="true" size={13} />
              Replace
            </Button>
            <input
              accept={ACCEPTED_ASSET_TYPES}
              disabled={replacingDisabled}
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file && !replacingDisabled) onReplace(file, uses.length);
              }}
              ref={replaceInput}
              tabIndex={-1}
              type="file"
            />
            <Button onClick={() => download(asset)}>
              <DownloadIcon aria-hidden="true" size={13} />
              Download
            </Button>
          </div>
        }
      />
    </aside>
  );
}

function DeleteAssets({ assets, onClose, onConfirm }: { assets: Asset[]; onClose: () => void; onConfirm: () => void }) {
  const { lookup, retry } = useAssetUses(assets);
  const uses = lookup?.uses ?? [];
  const many = assets.length > 1;
  const message = lookup === null
    ? "Checking current and previous files in content and on staging…"
    : !lookup.complete
      ? lookup.problem ?? "Some uses couldn’t be checked. Check again before deleting."
      : uses.length
        ? `Still in use by ${describeUses(uses).toLowerCase()}. Remove those references first.${uses.some(use => use.live) ? " Publish the updated live records." : ""}${uses.some(use => use.snapshot === "staging") ? " Publish the changes to staging." : ""}${many ? " To delete other assets, cancel and deselect the ones in use." : ""}`
        : "Unused files, including earlier versions, are removed after the next publish goes live. This can’t be undone.";
  return (
    <ConfirmDialog
      confirmDisabled={!lookup?.complete || uses.length > 0}
      confirmLabel={many ? `Delete ${plural(assets.length, "asset")}` : "Delete asset"}
      description={message}
      onConfirm={onConfirm}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      open
      title={many ? `Delete ${plural(assets.length, "asset")}?` : `Delete ${assets[0].name}?`}
    >
      {lookup && !lookup.complete ? <Button className="mb-3" onClick={retry}>Check again</Button> : null}
      {many ? (
        <ul aria-label="Selected assets" className="mb-4 grid max-h-[32dvh] list-none gap-1 overflow-y-auto rounded-cms border border-cms-line bg-cms-surface p-2 text-ui">
          {assets.map((asset) => (
            <li className="flex items-baseline justify-between gap-2" key={asset.id}>
              <span className="min-w-0 wrap-anywhere">{asset.name}</span>
              {assetFileUrls(asset.record.values).some((url) => uses.some((use) => use.assetUrl === url))
                ? <span className="shrink-0 text-micro text-cms-draft">In use</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </ConfirmDialog>
  );
}
