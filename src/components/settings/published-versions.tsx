import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import type { MembersView } from "@three-acts/authoring/agency";
import { useCmsConnection, type SiteAdministration } from "../../cms/backend-context";
import { itemState, restSiteHistory, type ItemState, type PublishedItem, type PublishedVersion, type SiteHistory } from "../../cms/site-history";
import type { CmsCollection, CmsRecord } from "../../cms/types";
import { formatDateTime } from "../../lib/format";
import { getRecordTitle } from "../../lib/records";
import { Button, ConfirmDialog, ScrollArea, useToast } from "../atoms";
import { Toggle } from "../atoms/editor";
import { EditorSection } from "../editor";
import { historyFailure, restoreFailure, type ContentFailure } from "../site-content/content-errors";
import { ContentStatus, SaveFailure } from "../site-content/content-status";

const VERSIONS = 25;
const ITEMS = 100;
const items = (count: number) => `${count} ${count === 1 ? "item" : "items"}`;

type Props = {
  administration: Pick<SiteAdministration, "members">;
  onOpenRecord?: (collectionId: string, recordId: string) => void;
  onRestored: () => void;
};

/** Every publish of the site, to bring back an item as it was, including one that was deleted. */
export function PublishedVersions({ administration: { members: loadMembers }, onOpenRecord, onRestored }: Props) {
  const { apiFetch, backend } = useCmsConnection();
  const client = useMemo<Promise<SiteHistory>>(() => backend.name === "mock"
    ? import("../../cms/mock-adapter").then((module) => module.mockSiteHistory)
    : Promise.resolve(restSiteHistory(apiFetch)), [apiFetch, backend.name]);
  const [versions, setVersions] = useState<PublishedVersion[]>();
  const [more, setMore] = useState(false);
  const [failure, setFailure] = useState<ContentFailure>();
  const [loading, setLoading] = useState(true);
  const [offset, setOffset] = useState({ value: 0 });
  const [open, setOpen] = useState<PublishedVersion>();
  const [members, setMembers] = useState<MembersView>();
  const list = useRef<HTMLUListElement>(null);
  const returnTo = useRef<string | null>(null);

  useEffect(() => {
    let current = true;
    client.then((history) => history.versions(offset.value, VERSIONS)).then((next) => {
      if (!current) return;
      setVersions((previous) => {
        const known = new Set(offset.value ? previous?.map(({ revision }) => revision) : []);
        return [...(offset.value ? previous ?? [] : []), ...next.filter(({ revision }) => !known.has(revision))];
      });
      setMore(next.length === VERSIONS);
      setFailure(undefined);
    }, (error: unknown) => {
      if (current) setFailure(historyFailure(error, "Published versions aren’t available on this website.", "Published versions couldn’t be loaded. Check your connection and try again."));
    }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [client, offset]);
  useEffect(() => {
    let current = true;
    // Names are a nicety. Without them the list still shows when each publish happened.
    loadMembers().then((next) => { if (current) setMembers(next); }, () => {});
    return () => { current = false; };
  }, [loadMembers]);
  useEffect(() => {
    if (open || !returnTo.current) return;
    list.current?.querySelector<HTMLElement>(`[data-revision="${returnTo.current}"]`)?.focus();
    returnTo.current = null;
  }, [open]);

  function load(value: number) {
    setLoading(true);
    setFailure(undefined);
    setOffset({ value });
  }
  const nameOf = (id: string | null) => id && [...(members?.members ?? []), ...(members?.agencyAdmins ?? [])].find((person) => person.id === id)?.name;

  if (open) {
    return <VersionItems client={client} key={open.revision} onBack={() => { returnTo.current = open.revision; setOpen(undefined); }} onOpenRecord={onOpenRecord} onRestored={onRestored} version={open} />;
  }
  if (!versions) {
    return <div className="p-4"><ContentStatus failure={failure} label="Loading published versions…" onRetry={() => load(0)} /></div>;
  }
  return (
    <ScrollArea className="min-h-0 flex-1">
      <EditorSection title="Earlier versions of your live site">
        <p className="m-0 mb-3 text-cms-muted">A copy is kept each time you publish. Open one to bring back an item as it was, even if it’s been deleted.</p>
        {versions.length ? (
          <ul className="m-0 grid list-none gap-1 p-0" ref={list}>
            {versions.map((version, index) => {
              const name = nameOf(version.actor);
              return (
                <li key={version.revision}>
                  <Button className="h-control w-full justify-between" data-revision={version.revision} onClick={() => setOpen(version)}>
                    <span className="min-w-0 truncate"><span className="tabular-nums">{formatDateTime(version.publishedAt)}</span>{name ? <span className="font-normal text-cms-muted"> by {name}</span> : null}</span>
                    <span className="flex shrink-0 items-center gap-2 font-normal text-cms-subtle">
                      {[index === 0 ? "Latest" : "", items(version.itemCount)].filter(Boolean).join(" · ")}
                      <CaretRightIcon aria-hidden="true" size={12} />
                    </span>
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : <p className="m-0 text-cms-text">Nothing has been published yet. Your first publish appears here.</p>}
        {failure ? <p className="m-0 mt-3 text-cms-danger" role="alert">{failure.final ? failure.message : "Older versions couldn’t be loaded. Try again."}</p> : null}
        {(more || failure) && !failure?.final ? <Button className="mt-3" disabled={loading} onClick={() => load(versions.length)}>{loading ? "Loading…" : "Show older versions"}</Button> : null}
      </EditorSection>
    </ScrollArea>
  );
}

type Row = { item: PublishedItem; collection: CmsCollection; current?: CmsRecord; state: ItemState };
const stateLabel: Record<ItemState, string> = { deleted: "Deleted since", changed: "Changed since", same: "Same as now" };

function VersionItems({ client, onBack, onOpenRecord, onRestored, version }: {
  client: Promise<SiteHistory>;
  onBack: () => void;
  onOpenRecord?: (collectionId: string, recordId: string) => void;
  onRestored: () => void;
  version: PublishedVersion;
}) {
  const { backend: { data } } = useCmsConnection();
  const toast = useToast();
  const [rows, setRows] = useState<Row[]>();
  const [skipped, setSkipped] = useState(0);
  const [loadFailure, setLoadFailure] = useState<ContentFailure>();
  const [attempt, setAttempt] = useState(0);
  const [all, setAll] = useState(false);
  const [asking, setAsking] = useState<Row>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ContentFailure>();
  const heading = useRef<HTMLHeadingElement>(null);

  const read = useCallback(async () => {
    const history = await client;
    const published: PublishedItem[] = [];
    // A version is one snapshot, so its pages can't shift while they're read.
    for (let offset = 0; offset < version.itemCount; offset += ITEMS) {
      const page = await history.items(version.revision, offset, ITEMS);
      published.push(...page);
      if (page.length < ITEMS) break;
    }
    const collections = new Map((await data.listCollections()).map((collection) => [collection.id, collection]));
    const ids = [...new Set(published.map(({ collection }) => collection))].filter((id) => collections.has(id));
    const current = new Map(await Promise.all(ids.map(async (id) =>
      [id, new Map((await data.listRecords(id)).records.map((record) => [record.id, record]))] as const)));
    return {
      // A collection that has been removed has nowhere to restore to.
      skipped: published.filter(({ collection }) => !collections.has(collection)).length,
      rows: published.flatMap((item): Row[] => {
        const collection = collections.get(item.collection);
        const record = current.get(item.collection)?.get(item.id);
        return collection ? [{ item, collection, current: record, state: itemState(collection, item, record) }] : [];
      })
    };
  }, [client, data, version]);

  useEffect(() => {
    let current = true;
    read().then((next) => {
      if (!current) return;
      setRows(next.rows);
      setSkipped(next.skipped);
      setLoadFailure(undefined);
    }, (error: unknown) => {
      if (current) setLoadFailure(historyFailure(error, "This version is no longer available. Go back and choose another.", "This version couldn’t be loaded. Check your connection and try again."));
    });
    return () => { current = false; };
  }, [attempt, read]);
  useEffect(() => heading.current?.focus(), []);

  function reload() {
    setFailure(undefined);
    setLoadFailure(undefined);
    setRows(undefined);
    setAttempt((count) => count + 1);
  }

  const title = ({ collection, item }: Row) => getRecordTitle(collection, { id: item.id, values: item.values } as CmsRecord);

  async function restore(row: Row) {
    setBusy(true);
    setFailure(undefined);
    try {
      const restored = await (await client).restore(version.revision, row.item, row.current?.modifiedAt ?? null);
      toast.push({
        tone: "success", title: `Restored “${title(row)}”`, description: "Check it, then publish it to update your live site.", duration: 10_000,
        actions: onOpenRecord ? [{ label: "Open item", onClick: () => onOpenRecord(row.collection.id, restored.id) }] : undefined
      });
      onRestored();
      // The restored item is now the current one. A deleted item comes back under a new ID, so it can't be added twice.
      setRows((current) => current?.map((entry) => entry === row ? { ...entry, current: restored, state: "same" } : entry));
    } catch (error) {
      setFailure(restoreFailure(error));
    } finally {
      setBusy(false);
      // The outcome is at the top, and the button that was used may be gone.
      heading.current?.focus();
    }
  }

  const shown = rows?.filter(({ state }) => all || state !== "same") ?? [];
  const groups = new Map<string, Row[]>();
  for (const row of shown) groups.set(row.collection.label, [...(groups.get(row.collection.label) ?? []), row]);
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="grid gap-3 p-4">
        <Button className="-ml-2 justify-self-start" onClick={onBack} variant="ghost"><ArrowLeftIcon aria-hidden="true" size={13} /> All versions</Button>
        <h2 className="m-0 text-ui-lg font-semibold text-cms-text outline-none" ref={heading} tabIndex={-1}>Published {formatDateTime(version.publishedAt)}</h2>
        {failure ? <SaveFailure failure={failure} onReload={reload} /> : null}
        {!rows ? <ContentStatus failure={loadFailure} label="Comparing with your content now…" onRetry={reload} /> : (
          <>
            <div className="flex items-center justify-between gap-3">
              <p className="m-0 text-cms-muted">Items that have changed or been deleted since then. Restoring one makes a draft, so your live site stays the same until you publish.</p>
              <label className="flex shrink-0 items-center gap-2 text-cms-muted">Show every item<Toggle checked={all} onChange={setAll} /></label>
            </div>
            {shown.length ? [...groups].map(([label, group]) => (
              <section className="grid gap-1" key={label}>
                <h3 className="m-0 mb-1 font-medium text-cms-muted">{label}</h3>
                <ul className="m-0 grid list-none gap-1 p-0">
                  {group.map((row) => (
                    <li className="flex min-h-control items-center gap-3 rounded-cms border border-cms-line-strong bg-cms-surface py-1 pl-2 pr-1" key={`${row.collection.id}/${row.item.id}`}>
                      <span className="min-w-0 flex-1 truncate text-cms-text">{title(row)}</span>
                      <span className={row.state === "deleted" ? "shrink-0 text-cms-danger" : "shrink-0 text-cms-subtle"}>{stateLabel[row.state]}</span>
                      {row.state === "same" ? null : <Button aria-label={`Restore ${title(row)}`} disabled={busy} onClick={() => setAsking(row)}>Restore</Button>}
                    </li>
                  ))}
                </ul>
              </section>
            )) : <p className="m-0 text-cms-text" role="status">Nothing has changed since this version was published.</p>}
            {skipped ? <p className="m-0 text-cms-subtle">{items(skipped)} can’t be restored because {skipped === 1 ? "its collection has" : "their collections have"} been removed.</p> : null}
          </>
        )}
      </div>
      <ConfirmDialog
        confirmLabel="Restore"
        confirmVariant="primary"
        description={asking?.state === "deleted"
          ? "It’s added back as a new item, not yet published. Other items that linked to it need to be linked again. Your live site stays the same until you publish."
          : "This replaces the draft you have now. You can undo it from the item’s version history. Your live site stays the same until you publish."}
        onConfirm={() => { if (asking) void restore(asking); }}
        onOpenChange={(next) => { if (!next) setAsking(undefined); }}
        open={asking !== undefined}
        title={`Restore “${asking ? title(asking) : ""}”?`}
      />
    </ScrollArea>
  );
}
