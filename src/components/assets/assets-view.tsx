import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { ArrowSquareOutIcon, ArrowsClockwiseIcon, CopyIcon, DownloadIcon, FileIcon, FileTextIcon, FilmStripIcon, ImageIcon, LinkSimpleIcon, UploadIcon, XIcon } from "@phosphor-icons/react";
import { ApiRequestError } from "@three-acts/sdk";
import { cn } from "../../lib/class-names";
import { useCmsConnection } from "../../cms/backend-context";
import { describeCmsError } from "../../cms/errors";
import { createPrivateMediaClient } from "../../cms/private-media-client";
import { isCmsError } from "../../cms/types";
import type { CmsCollectionSummary, CmsRecord } from "../../cms/types";
import { getImageDimensions } from "../../lib/image-dimensions";
import { Bar, BareIconButton, Button, Checkbox, ConfirmDialog, DetailList, DetailRow, focusRing, FormField, iconButtonVariants, Input, NavItem, ScrollArea, Section, Select, Tooltip, useToast } from "../atoms";
import { Toggle } from "../atoms/editor";
import * as SitePanel from "../site/site-panel";
import * as Toolbar from "../workspace/toolbar";
import { RecordResultCount, ViewOptions, type ViewOption } from "../workspace/record-filters";
import {
  ACCEPTED_ASSET_SUMMARY,
  ACCEPTED_ASSET_TYPES,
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

/** A dropped connection reads as one; anything else is the API's own reason. */
function describeUploadError(error: unknown): string {
  return isCmsError(error) && error.code === "unavailable" ? "The connection dropped before it finished." : describeCmsError(error);
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** A file on its way in: a card in the grid until it's an asset, or until a failed one is retried or let go. */
type PendingUpload = { key: string; file: File; failed: boolean };

/**
 * The site's files: the Assets panel (kinds with counts), the grid with
 * search, filter and sort, Select for bulk download and delete, uploads by
 * button or drop, and the open asset's details beside the grid.
 */
export function AssetsView({ collection }: { collection: CmsCollectionSummary }) {
  const { apiFetch, backend } = useCmsConnection();
  const { data, storage } = backend;
  const toast = useToast();
  const privateClient = useMemo(() => backend.name === "rest" ? createPrivateMediaClient(apiFetch) : null, [apiFetch, backend.name]);
  const [showPrivate, setShowPrivate] = useState(false);
  const [privateAvailable, setPrivateAvailable] = useState(false);
  const [records, setRecords] = useState<CmsRecord[] | null>(null);
  const [kind, setKind] = useState<AssetKind | "all">("all");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<AssetFilter>("all");
  const [sort, setSort] = useState<AssetSort>("uploaded-desc");
  const [openId, setOpenId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [pending, setPending] = useState<PendingUpload[]>([]);
  const [dragging, setDragging] = useState(false);
  const [deleting, setDeleting] = useState<Asset[] | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);

  const load = useCallback(() => {
    data.listRecords(collection.id)
      .then(({ records: loaded }) => setRecords(loaded))
      .catch((error: unknown) => {
        setRecords([]);
        toast.push({ tone: "error", title: "Assets didn’t load", description: describeCmsError(error), actions: [{ label: "Try again", onClick: () => load() }] });
      });
  }, [collection.id, data, toast]);

  useEffect(() => {
    load();
  }, [load]);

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

  const assets = useMemo(() => (records ?? []).map(toAsset), [records]);
  const counts = useMemo(() => {
    const byKind = { all: assets.length, image: 0, video: 0, document: 0 };
    for (const asset of assets) byKind[asset.kind] += 1;
    return byKind;
  }, [assets]);
  const shown = useMemo(() => viewAssets(assets, { filter, kind, query, sort }), [assets, filter, kind, query, sort]);
  const total = counts[kind];
  const open = assets.find((asset) => asset.id === openId) ?? null;
  const title = KINDS.find((entry) => entry.id === kind)?.title ?? "All assets";
  // Files on their way in follow the view too: the panel's kind and the search. A filter hides them (they have no alt text or flags yet).
  const shownPending = pending.filter(({ file }) =>
    filter === "all"
    && (kind === "all" || assetKindOf(mediaTypeOf(file.type, file.name)) === kind)
    && (!query.trim() || file.name.toLowerCase().includes(query.trim().toLowerCase()))
  );

  function replaceRecord(next: CmsRecord) {
    setRecords((current) => current?.map((record) => (record.id === next.id ? next : record)) ?? current);
  }

  // --- Uploads -------------------------------------------------------------

  async function uploadOne(file: File): Promise<CmsRecord> {
    const [result, dimensions] = await Promise.all([
      storage.uploadAsset(collection.id, "file", file),
      file.type.startsWith("image/") ? getImageDimensions(file) : Promise.resolve(null)
    ]);
    return data.createRecord(collection.id, {
      assetName: file.name,
      altText: "",
      license: "owned",
      sensitive: false,
      file: result.url,
      fileType: mediaTypeOf(file.type, file.name),
      fileSize: result.size,
      width: dimensions?.width ?? 0,
      height: dimensions?.height ?? 0,
      uploadedAt: new Date().toISOString()
    });
  }

  async function upload(files: File[]) {
    const refused = files.filter((file) => !isAcceptedAssetFile(file));
    const accepted = files.filter(isAcceptedAssetFile);
    if (refused.length > 0) {
      const names = refused.length === 1 ? `${refused[0].name} wasn’t` : `${refused[0].name} and ${plural(refused.length - 1, "other")} weren’t`;
      toast.push({ tone: "warning", emphasis: "tinted", title: "That file type isn’t accepted here.", description: `${names} uploaded. Use ${ACCEPTED_ASSET_SUMMARY}.`, duration: 8000 });
    }
    if (accepted.length === 0) return;

    const batch = accepted.map((file, index) => ({ key: `${Date.now()}-${index}-${file.name}`, file, failed: false }));
    setPending((current) => [...batch, ...current.filter(({ failed }) => !failed)]);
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
        const record = await uploadOne(item.file);
        setRecords((current) => [record, ...(current ?? [])]);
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
    const failedKeys = new Set(failures.map(({ upload: item }) => item.key));
    const letGo = () => setPending((current) => current.filter(({ key }) => !failedKeys.has(key)));
    toast.update(toastId, {
      tone: "error",
      emphasis: "tinted",
      title: failures.length === 1 ? `${failures[0].upload.file.name} didn’t upload` : `${plural(failures.length, "file")} didn’t upload`,
      description: `${describeUploadError(failures[0].error)}${uploaded > 0 ? ` The other ${plural(uploaded, "file")} ${uploaded === 1 ? "is" : "are"} uploaded.` : ""}`,
      actions: [{
        label: "Try again",
        onClick: () => {
          letGo();
          void upload(failures.map(({ upload: item }) => item.file));
        }
      }],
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
      void upload([...event.dataTransfer.files]);
    }
  };

  // --- Details, selection, delete --------------------------------------------

  async function save(asset: Asset, values: Partial<CmsRecord["values"]>) {
    try {
      const saved = await data.saveRecord(collection.id, { ...asset.record, values: { ...asset.record.values, ...values } }, { expectedModifiedAt: asset.record.modifiedAt });
      replaceRecord(saved);
    } catch (error) {
      toast.push({ tone: "error", emphasis: "tinted", title: `${asset.name} wasn’t saved`, description: describeCmsError(error), actions: [{ label: "Reload", onClick: () => load() }] });
    }
  }

  async function replace(asset: Asset, file: File) {
    if (!isAcceptedAssetFile(file)) {
      toast.push({ tone: "warning", emphasis: "tinted", title: "That file type isn’t accepted here.", description: `${file.name} wasn’t uploaded. Use ${ACCEPTED_ASSET_SUMMARY}.`, duration: 8000 });
      return;
    }
    const toastId = toast.push({ tone: "loading", title: `Replacing ${asset.name}…`, description: "You can keep working." });
    try {
      const [result, dimensions] = await Promise.all([
        storage.uploadAsset(collection.id, "file", file),
        file.type.startsWith("image/") ? getImageDimensions(file) : Promise.resolve(null)
      ]);
      const saved = await data.saveRecord(collection.id, {
        ...asset.record,
        values: {
          ...asset.record.values,
          assetName: file.name,
          file: result.url,
          fileType: mediaTypeOf(file.type, file.name),
          fileSize: result.size,
          width: dimensions?.width ?? 0,
          height: dimensions?.height ?? 0,
          uploadedAt: new Date().toISOString()
        }
      }, { expectedModifiedAt: asset.record.modifiedAt });
      replaceRecord(saved);
      toast.update(toastId, {
        tone: "success",
        title: `Replaced with ${file.name}`,
        duration: 4000
      });
    } catch (error) {
      toast.update(toastId, { tone: "error", emphasis: "tinted", title: `${asset.name} wasn’t replaced`, description: describeUploadError(error), actions: [{ label: "Try again", onClick: () => void replace(asset, file) }] });
    }
  }

  function toggleSelected(id: string) {
    setSelected((current) => {
      const next = new Set(current ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function confirmDelete(targets: Asset[]) {
    // Each delete rechecks the site's references. Bound concurrent scans on large selections.
    const results: PromiseSettledResult<void>[] = [];
    for (let index = 0; index < targets.length; index += 4) {
      const batch = targets.slice(index, index + 4);
      results.push(...await Promise.allSettled(batch.map(asset => data.deleteRecord(collection.id, asset.id))));
    }
    const deleted = new Set(targets.filter((_, index) => results[index].status === "fulfilled").map(({ id }) => id));
    setRecords((current) => current?.filter(({ id }) => !deleted.has(id)) ?? current);
    if (openId && deleted.has(openId)) setOpenId(null);
    setSelected(null);
    const failed = targets.length - deleted.size;
    if (failed === 0) {
      toast.push({
        tone: "success",
        title: deleted.size === 1 ? `Deleted ${targets[0].name}` : `Deleted ${plural(deleted.size, "asset")}`,
        // The API keeps the stored files until the next publish is live (collectDeletedFiles).
        description: deleted.size === 1 ? "Its stored file is deleted at the next publish." : "Their stored files are deleted at the next publish.",
        duration: 4000
      });
    } else {
      const firstError = results.find((result): result is PromiseRejectedResult => result.status === "rejected")?.reason;
      toast.push({ tone: "error", emphasis: "tinted", title: `${plural(failed, "asset")} weren’t deleted`, description: describeCmsError(firstError) });
    }
  }

  const selectedAssets = selected ? shown.filter(({ id }) => selected.has(id)) : [];

  let body: ReactNode;
  if (records === null) {
    body = <CenteredMessage title="Loading assets…" />;
  } else if (dragging) {
    body = <DropZone onBrowse={chooseFiles} />;
  } else if (assets.length === 0 && pending.length === 0) {
    body = <CenteredMessage description="Upload images, video and documents here, then pick them in any field on the site." title="No assets yet" />;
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
            <li className="group/asset relative" key={asset.id}>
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
            <NavItem active={!showPrivate && kind === entry.id} count={records ? counts[entry.id] : undefined} key={entry.id} onSelect={() => {
              setShowPrivate(false);
              setKind(entry.id);
            }}>
              {entry.label}
            </NavItem>
          ))}
          {privateAvailable ? <NavItem active={showPrivate} onSelect={() => setShowPrivate(true)}>Private files</NavItem> : null}
        </SitePanel.List>
      </SitePanel.Root>

      {showPrivate && privateClient ? <PrivateAssetsView client={privateClient} /> : <>
      <section aria-label={title} className="relative flex min-h-0 min-w-0 flex-1 flex-col" {...dropHandlers}>
        <Toolbar.Root kind="assets" title={title}>
          {selected ? (
            <>
              <Toolbar.SelectionTitle count={selected.size} />
              <Toolbar.Actions>
                <Button disabled={selectedAssets.length === 0} onClick={() => selectedAssets.forEach(download)}>
                  <DownloadIcon aria-hidden="true" size={13} />
                  Download
                </Button>
                <Toolbar.DeleteSelected disabled={selectedAssets.length === 0} onClick={() => setDeleting(selectedAssets)} />
                <Toolbar.CancelSelection onClick={() => setSelected(null)} />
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
                <Toolbar.StartSelection disabled={assets.length === 0} onClick={() => setSelected(new Set())} />
                <Button onClick={chooseFiles} variant="primary">
                  <UploadIcon aria-hidden="true" size={13} />
                  Upload
                </Button>
              </Toolbar.Actions>
            </>
          )}
        </Toolbar.Root>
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
              ? <span className="text-ui tabular-nums text-cms-muted" role="status">{selected.size} of {shown.length} selected</span>
              : <RecordResultCount count={shown.length} noun="asset" total={total} />}
        </footer>
      </section>

      {open && !selected ? (
        <AssetDetails asset={open} key={open.id} onClose={() => setOpenId(null)} onDelete={() => setDeleting([open])} onReplace={file => void replace(open, file)} onSave={(values) => void save(open, values)} />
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
          <KindIcon kind={kind} mediaType={item.file.type} />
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

function AssetDetails({ asset, onClose, onDelete, onReplace, onSave }: { asset: Asset; onClose: () => void; onDelete: () => void; onReplace: (file: File) => void; onSave: (values: Partial<CmsRecord["values"]>) => void }) {
  const toast = useToast();
  const replaceInput = useRef<HTMLInputElement>(null);
  const [alt, setAlt] = useState(asset.alt);
  const lookup = useAssetUses([asset]);
  const locked = !lookup?.complete || lookup.uses.length > 0;
  const uses = lookup?.uses ?? [];
  const facts: Array<[string, string]> = [
    ["Type", typeLabel(asset)],
    ...(asset.width > 0 && asset.height > 0 ? [["Dimensions", `${asset.width} × ${asset.height}`] as [string, string]] : []),
    ...(asset.size > 0 ? [["Size", formatBytes(asset.size)] as [string, string]] : []),
    ["Uploaded", asset.uploadedAt ? dateFormat.format(new Date(asset.uploadedAt)) : "—"]
  ];

  function saveAlt() {
    if (alt !== asset.alt) onSave({ altText: alt });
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
                  void navigator.clipboard?.writeText(new URL(asset.url, window.location.href).toString())
                    .then(() => toast.push({ tone: "success", title: "Link copied", duration: 2500 }));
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
        start={<h2 className="m-0 text-ui font-medium text-cms-text">Asset</h2>}
      />
      <ScrollArea className="min-h-0 flex-1" viewportClassName="p-3">
        <Thumbnail asset={asset} className="aspect-4/3 rounded-cms-lg" key={asset.url} />
        <div className="mb-4 mt-3 grid gap-0.5">
          <p className="m-0 break-all text-ui font-medium text-cms-text">{asset.name}</p>
          <p className="m-0 text-micro text-cms-subtle">{detailsMeta(asset)}</p>
        </div>
        {asset.kind === "image" ? (
          <FormField description="Describe the image for screen readers." label="Alt text">
            <Input
              onBlur={saveAlt}
              onKeyDown={(event) => {
                if (event.key === "Enter") saveAlt();
              }}
              onValueChange={setAlt}
              placeholder="What the image shows"
              value={alt}
            />
          </FormField>
        ) : null}
        <FormField label="License">
          <Select onValueChange={(license) => onSave({ license })} options={licenseOptions} value={asset.license || "unknown"} />
        </FormField>
        <FormField description="Blurred until someone clicks it." inline label="Sensitive">
          <Toggle checked={asset.sensitive} onChange={(sensitive) => onSave({ sensitive })} />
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

        <Section className="mt-4" inset={false} level={3} title={lookup === null ? "Used in…" : uses.length > 0 ? `Used in ${plural(uses.length, "place")}` : lookup.complete ? "Not used yet" : "Where used"}>
          {uses.length > 0 ? (
            <ul className="m-0 grid list-none gap-2 p-0 text-ui">
              {uses.map((use) => (
                <li className="flex min-w-0 items-center gap-2" key={`${use.collectionId}/${use.recordId}/${use.fieldPath}/${use.snapshot}`}>
                  <LinkSimpleIcon aria-hidden="true" className="shrink-0 text-cms-subtle" size={12} />
                  <span className="shrink-0 text-cms-muted">{use.collectionLabel}</span>
                  <span className="min-w-0 break-words text-cms-text">
                    {use.recordTitle} · {use.fieldLabel}
                    {use.snapshot !== "working" && <span className="text-cms-muted"> · {use.snapshot === "published" ? "Live" : "Staging"}</span>}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {uses.length > 0 ? (
            <p className="mb-0 mt-2 text-ui leading-5 text-cms-muted" role="status">
              To delete or replace this file, remove the references above and publish the changes to any sites that use it.
            </p>
          ) : null}
          {lookup === null ? <p className="m-0 text-ui text-cms-subtle">Checking pages and records…</p> : null}
          {lookup && !lookup.complete ? <p className="m-0 text-ui text-cms-subtle" role="status">{lookup.problem ?? "Couldn’t verify every use. Reopen the asset to try again."}</p> : null}
        </Section>
        <Bar
          className="-mx-3 mt-3"
          edge="top"
          end={<Toolbar.DeleteSelected disabled={locked} onClick={onDelete} />}
          render={<footer />}
          start={
            <div className="flex items-center gap-1.5">
              <Button disabled={locked} onClick={() => replaceInput.current?.click()}>
                <ArrowsClockwiseIcon aria-hidden="true" size={13} />
                Replace
              </Button>
              <input
                accept={ACCEPTED_ASSET_TYPES}
                disabled={locked}
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!locked && file) onReplace(file);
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
      </ScrollArea>
    </aside>
  );
}

function DeleteAssets({ assets, onClose, onConfirm }: { assets: Asset[]; onClose: () => void; onConfirm: () => void }) {
  const lookup = useAssetUses(assets);
  const uses = lookup?.uses ?? [];
  const many = assets.length > 1;
  const blocked = !lookup?.complete || uses.length > 0;
  const used = new Set(uses.map(use => use.assetUrl));
  const affected = assets.filter(asset => used.has(asset.url));
  const count = new Set(uses.map(use => use.collectionId + "/" + use.recordId)).size;
  const description = lookup === null
    ? "Checking for references in content and on staging…"
    : uses.length
      ? `${describeUses(uses)} still ${count === 1 ? "references" : "reference"} ${affected[0]?.name ?? "a selected asset"}${affected.length > 1 ? ` and ${affected.length - 1} more` : ""}. Remove these references and publish the changes before deleting. No files will be deleted.`
      : !lookup.complete ? lookup.problem ?? "Couldn’t verify every use. Cancel and try again." :
        `The stored ${many ? "files are" : "file is"} removed at the next publish. This can’t be undone.`;
  return (
    <ConfirmDialog
      confirmDisabled={blocked}
      confirmLabel={many ? `Delete ${plural(assets.length, "asset")}` : "Delete asset"}
      description={description}
      onConfirm={onConfirm}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      open
      title={uses.length ? "Files still in use" : many ? `Delete ${plural(assets.length, "asset")}?` : `Delete ${assets[0].name}?`}
    />
  );
}
