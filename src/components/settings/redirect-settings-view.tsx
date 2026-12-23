import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import type { AssetField, CmsCollectionSummary, CmsRecord, CmsRecordValue, FileField, ImageField, LinkField, VideoField } from "../../cms/types";
import { isCmsError, isReadOnlyField, parseLinkValue, serializeFileValue, serializeImageValue, serializeLinkValue, serializeVideoValue } from "../../cms/types";
import { useCmsBackend } from "../../cms/backend-context";
import { describeCmsError } from "../../cms/errors";
import { useAfterSave } from "../../hooks/use-after-save";
import { useReportSaving } from "../../workspace/navigation";
import { discardPageCopy } from "../../lib/discard-copy";
import { canCreate as canCreateRecords } from "../../lib/records";
import { recordsToCsv } from "../../lib/export-records";
import { assertShowableImage, getImageDimensions } from "../../lib/image-dimensions";
import { ConfirmDialog, rememberAssetMeta, useToast, type ToastOptions } from "../atoms";
import { RecordEditor } from "../editor";
import { fieldsOfError } from "../../workspace/record-session";
import { ImportScreen } from "../import";
import { redirectImport } from "../import/area-imports";
import * as Toolbar from "../workspace/toolbar";
import { CollectionLoadState } from "../workspace/collection-load-state";
import { RecordListPane } from "../workspace/record-list-pane";
import { RecordTable } from "../workspace/record-table";
import type { SettingsViewProps } from "./index";

type Props = Pick<SettingsViewProps, "initialRecordId" | "onDirtyChange" | "onSaved"> & {
  collection: CmsCollectionSummary;
  downloadName: string;
  newLabel: string;
  title: string;
};

export function CollectionSettingsView({ collection, downloadName, initialRecordId, newLabel, onDirtyChange, onSaved, title }: Props) {
  const { data, storage } = useCmsBackend();
  const [records, setRecords] = useState<CmsRecord[]>([]);
  const [draft, setDraft] = useState<CmsRecord | null>(null);
  const [saved, setSaved] = useState<CmsRecord | null>(null);
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  useReportSaving(isSaving);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Array<{ field: string; message: string }>>([]);
  const [hasConflict, setHasConflict] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null);
  const [focusRecordId, setFocusRecordId] = useState<string | null>(null);
  const savingRef = useRef(false);
  // New creates the rule straight away: one that is left without being saved is deleted again.
  const unsaved = useRef<string | null>(null);
  const toast = useToast();
  // Create and delete failures leave the loaded table in place with a persistent toast.
  const listErrorToast = useRef<string | null>(null);

  // Base UI's toast manager flushes synchronously; every call is deferred out of React's update.
  function showListError(title: string, description: string, retry?: { label: string; run: () => void }) {
    const options: ToastOptions = {
      tone: "error",
      emphasis: "tinted",
      title,
      description,
      actions: retry ? [{ label: retry.label, onClick: retry.run }] : undefined,
      onClose: () => { listErrorToast.current = null; }
    };
    window.setTimeout(() => {
      if (listErrorToast.current) toast.update(listErrorToast.current, options);
      else listErrorToast.current = toast.push(options);
    }, 0);
  }
  function clearListError() {
    const id = listErrorToast.current;
    if (!id) return;
    listErrorToast.current = null;
    window.setTimeout(() => toast.dismiss(id), 0);
  }
  useEffect(
    () => () => {
      // Leaving the screen closes its list error: it would describe a list that's no longer shown.
      const id = listErrorToast.current;
      if (id) window.setTimeout(() => toast.dismiss(id), 0);
    },
    [toast]
  );
  function notify(message: string | { title: string; description: string }) {
    const content = typeof message === "string" ? { title: message } : message;
    window.setTimeout(() => toast.push({ tone: "success", ...content, duration: 4000 }), 0);
  }

  const isDirty = Boolean(draft && saved && JSON.stringify(draft.values) !== JSON.stringify(saved.values));
  const filteredRecords = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return records;
    return records.filter((record) => Object.values(record.values).some((value) => typeof value !== "boolean" && String(value ?? "").toLowerCase().includes(needle)));
  }, [records, search]);
  const selectedRecords = filteredRecords.filter((record) => selectedIds.has(record.id));

  const dropUnsaved = useCallback(() => {
    const id = unsaved.current;
    if (!id) return;
    unsaved.current = null;
    setRecords((current) => current.filter((record) => record.id !== id));
    void data.deleteRecord(collection.id, id).then(onSaved, () => undefined);
  }, [collection.id, data, onSaved]);
  const leaveScreen = useEffectEvent(dropUnsaved);
  useEffect(() => () => leaveScreen(), []);

  // Consume a link from Assets on the first successful load, including a retry.
  const requestedId = useRef(initialRecordId);
  const onLoaded = useEffectEvent((next: CmsRecord[]) => {
    setRecords(next);
    const id = requestedId.current;
    requestedId.current = undefined;
    if (id) selectRecord(id, next);
    else if (attempt && next[0]) setFocusRecordId(next[0].id);
  });
  useEffect(() => {
    let mounted = true;
    data.listRecords(collection.id)
      .then(({ records: next }) => mounted && onLoaded(next))
      .catch((cause) => { if (mounted) setLoadError(describeCmsError(cause) || "Try again shortly."); })
      .finally(() => mounted && setIsLoading(false));
    return () => { mounted = false; };
  }, [attempt, collection.id, data]);

  useEffect(() => {
    if (draft || !focusRecordId || isLoading) return;
    const frame = requestAnimationFrame(() => {
      const row = [...document.querySelectorAll<HTMLElement>("[data-record-id]")].find((candidate) => candidate.dataset.recordId === focusRecordId);
      const fallback = document.querySelector<HTMLElement>('[data-toolbar-action="select"]');
      (row ?? fallback)?.focus();
      setFocusRecordId(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [draft, focusRecordId, isLoading, records]);

  useEffect(() => {
    onDirtyChange(isDirty);
    return () => onDirtyChange(false);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!isDirty && uploadingField === null) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [isDirty, uploadingField]);

  function reportError(cause: unknown) {
    setError(describeCmsError(cause));
    setHasConflict(isCmsError(cause) && cause.code === "conflict");
    setFieldErrors(fieldsOfError(collection, cause));
  }

  function resetFeedback() {
    setError(null);
    setHasConflict(false);
    setFieldErrors([]);
  }

  const guardAction = useAfterSave(isSaving, (action) => {
    if (isDirty) setPendingAction(() => action);
    else action();
  });

  // Opening a rule lands on the editor's heading, like a record in the workspace.
  const focusIntent = useRef<"heading" | "title" | null>(null);

  function selectRecord(id: string, available = records) {
    const record = available.find((item) => item.id === id);
    if (!record) {
      showListError("Redirect unavailable", "It may have been deleted. Check the redirect list.");
      return;
    }
    if (id !== unsaved.current) dropUnsaved();
    focusIntent.current = "heading";
    setDraft(record);
    setSaved(record);
    resetFeedback();
  }

  async function createRecord() {
    resetFeedback();
    try {
      const record = await data.createRecord(collection.id);
      dropUnsaved();
      unsaved.current = record.id;
      focusIntent.current = "title";
      setRecords((current) => [record, ...current]);
      setDraft(record);
      setSaved(record);
      onSaved();
    } catch (cause) {
      showListError(`Couldn't create a ${newLabel}`, describeCmsError(cause), { label: "Try again", run: () => void createRecord() });
    }
  }

  async function saveRecord() {
    if (!draft || savingRef.current) return;
    savingRef.current = true;
    setIsSaving(true);
    resetFeedback();
    const valuesAtStart = draft.values;
    try {
      const next = await data.saveRecord(collection.id, draft, { expectedModifiedAt: saved?.modifiedAt });
      setRecords((current) => current.map((record) => record.id === next.id ? next : record));
      setDraft((current) => {
        if (current?.id !== next.id) return current;
        const values = { ...next.values };
        for (const key of Object.keys(current.values)) {
          if (current.values[key] !== valuesAtStart[key]) values[key] = current.values[key];
        }
        return { ...next, values };
      });
      setSaved(next);
      if (unsaved.current === next.id) unsaved.current = null;
      onSaved();
    } catch (cause) { reportError(cause); }
    finally { savingRef.current = false; setIsSaving(false); }
  }

  function loadSaved(record: CmsRecord) {
    setDraft(record);
    setSaved(record);
    setRecords((current) => current.map((item) => item.id === record.id ? record : item));
    resetFeedback();
  }

  async function reloadRecord() {
    if (!draft) return;
    try {
      loadSaved(await data.getRecord(collection.id, draft.id));
    } catch (cause) { reportError(cause); }
  }

  async function duplicateRecord(record: CmsRecord) {
    try {
      const values = { ...record.values };
      for (const field of collection.fields) {
        if (isReadOnlyField(field)) { delete values[field.key]; continue; }
        if (field.type === "slug" || field.unique) {
          const base = String(values[field.key] ?? "");
          if (!base) continue;
          let copy = `${base}-copy`;
          let suffix = 2;
          while (records.some((item) => item.values[field.key] === copy)) copy = `${base}-copy-${suffix++}`;
          values[field.key] = copy;
        } else if (field.key === collection.titleField) {
          values[field.key] = `${String(values[field.key] ?? "Untitled")} (copy)`;
        }
      }
      const [copy] = await data.importRecords(collection.id, [values]);
      if (!copy) return;
      setRecords((current) => [copy, ...current]);
      setDraft(copy);
      setSaved(copy);
      resetFeedback();
      notify("Copy created");
      onSaved();
    } catch (cause) { reportError(cause); }
  }

  async function deleteRecords(ids: string[]) {
    const requested = new Set(ids);
    const firstIndex = filteredRecords.findIndex((record) => requested.has(record.id));
    const results = await Promise.allSettled(ids.map((id) => data.deleteRecord(collection.id, id)));
    const deleted = new Set(ids.filter((_, index) => results[index].status === "fulfilled"));
    const failed = results.filter((result) => result.status === "rejected").length;
    const neighbour = firstIndex < 0 ? null : (filteredRecords.slice(firstIndex).find((record) => !deleted.has(record.id)) ?? [...filteredRecords.slice(0, firstIndex)].reverse().find((record) => !deleted.has(record.id)) ?? null);
    setRecords((current) => current.filter((record) => !deleted.has(record.id)));
    setSelectedIds((current) => new Set([...current].filter((id) => !deleted.has(id))));
    if (draft && deleted.has(draft.id)) { setDraft(null); setSaved(null); }
    if (deleted.size > 0) {
      setFocusRecordId(neighbour?.id ?? null);
      notify(`Deleted ${deleted.size} ${deleted.size === 1 ? newLabel : collection.label.toLowerCase()}`);
      onSaved();
    }
    if (failed) {
      const remaining = ids.filter((id) => !deleted.has(id));
      showListError(`Couldn't delete ${failed} ${failed === 1 ? newLabel : collection.label.toLowerCase()}`, "They’re still selected.", { label: "Try again", run: () => void deleteRecords(remaining) });
    } else {
      clearListError();
      setSelectionMode(false);
    }
  }

  async function uploadAsset(field: AssetField | ImageField | VideoField | FileField | LinkField, file: File) {
    if (!draft) return;
    const recordId = draft.id;
    setUploadingField(field.key);
    resetFeedback();
    try {
      if (field.type === "image") await assertShowableImage(file);
      const [result, dimensions] = await Promise.all([
        storage.uploadAsset(collection.id, field.key, file),
        field.type === "image" ? getImageDimensions(file) : Promise.resolve(null)
      ]);
      rememberAssetMeta(result.url, { fileName: result.fileName, size: result.size });
      setDraft((current) => {
        if (current?.id !== recordId) return current;
        let value = result.url;
        if (field.type === "link") value = serializeLinkValue({ type: "file", href: result.url, target: parseLinkValue(current.values[field.key])?.target ?? "_self", fileName: result.fileName, size: result.size, contentType: file.type });
        if (field.type === "image") value = serializeImageValue({ src: result.url, alt: "", fileName: result.fileName, size: result.size, ...(dimensions ?? {}) });
        if (field.type === "file") value = serializeFileValue({ src: result.url, fileName: result.fileName, size: result.size, contentType: file.type });
        if (field.type === "video") value = serializeVideoValue({ src: result.url, fileName: result.fileName, size: result.size, contentType: file.type });
        return { ...current, values: { ...current.values, [field.key]: value } };
      });
    } catch (cause) { reportError(cause); }
    finally { setUploadingField(null); }
  }

  async function importRecords(rows: Array<Record<string, CmsRecordValue>>) {
    try {
      // A From path that already redirects is skipped, not refused.
      const imported = await data.importRecords(collection.id, rows, { onExisting: "skip" });
      setRecords((current) => [...imported, ...current]);
      setIsImportOpen(false);
      notify(redirectImport.notice(imported.length, rows.length - imported.length));
      onSaved();
    } catch (cause) {
      // Some rows may be saved all the same (others refused, or no answer came): show what's there.
      await data.listRecords(collection.id).then(({ records: next }) => { setRecords(next); onSaved(); }, () => undefined);
      // The import screen shows the refusal as a toast.
      throw new Error(describeCmsError(cause));
    }
  }

  function toggleSelected(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function exportCsv(rows: CmsRecord[]) {
    const url = URL.createObjectURL(new Blob([recordsToCsv(collection, rows)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = downloadName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  // This screen owns its record state; the editor parts read it through a local source.
  const editorSource = RecordEditor.useLocalSource(
    { collection, record: draft, isDirty, isSaving, saveIssue: error, hasConflict, fieldErrors, uploadingField },
    {
      back: () => guardAction(() => { setFocusRecordId(draft?.id === unsaved.current ? null : draft?.id ?? null); dropUnsaved(); setDraft(null); setSaved(null); resetFeedback(); }),
      updateValue: (key, value) => {
        setFieldErrors((current) => current.filter((issue) => issue.field !== key));
        setDraft((current) => current ? { ...current, values: { ...current.values, [key]: value } } : current);
      },
      uploadAsset: (field, file) => void uploadAsset(field, file),
      uploadGallery: () => undefined,
      uploadGalleryItem: () => undefined,
      save: () => void saveRecord(),
      changeStatus: () => undefined,
      reload: () => guardAction(() => void reloadRecord()),
      onRestored: record => { loadSaved(record); onSaved(); },
      discard: () => guardAction(() => { setDraft(saved); resetFeedback(); }),
      duplicate: () => { if (draft) guardAction(() => void duplicateRecord(saved ?? draft)); },
      delete: () => { if (draft) void deleteRecords([draft.id]); },
      peekFocusIntent: () => focusIntent.current,
      consumeFocusIntent: () => { focusIntent.current = null; }
    }
  );
  const toggleSelectionMode = () => { setSelectionMode((current) => !current); setSelectedIds(new Set()); };

  if (isLoading || loadError) {
    return (
      <section aria-label={title} className="grid flex-1 place-items-center p-8 text-center">
        <CollectionLoadState
          description={loadError ?? ""}
          loading={isLoading}
          onRetry={() => {
            setLoadError(null);
            setIsLoading(true);
            setAttempt(current => current + 1);
          }}
          status={`Loading ${title.toLowerCase()}…`}
          title={`We couldn’t load ${title.toLowerCase()}`}
        />
      </section>
    );
  }

  return (
    <>
      {draft ? (
        <>
          <aside aria-label="Redirects" className="hidden w-72 shrink-0 flex-col border-r border-cms-line-strong xl:flex">
            <RecordListPane
              collection={collection}
              onCreate={() => { if (!uploadingField) guardAction(() => void createRecord()); }}
              onSelectRecord={(id) => {
                if (id !== draft.id && !uploadingField) guardAction(() => selectRecord(id));
              }}
              records={filteredRecords.some(row => row.id === draft.id) ? filteredRecords : [saved ?? draft, ...filteredRecords]}
              selectedRecordId={draft.id}
              title={title}
            />
          </aside>
          <RecordEditor.Provider source={editorSource}>
            <RecordEditor.Root>
              <RecordEditor.Header>
                <RecordEditor.Heading>
                  <RecordEditor.Back />
                  <RecordEditor.Title />
                </RecordEditor.Heading>
                <RecordEditor.Actions>
                  <RecordEditor.StatusLine>
                    <RecordEditor.SaveState />
                  </RecordEditor.StatusLine>
                  <RecordEditor.PublishActions><RecordEditor.SaveButton /></RecordEditor.PublishActions>
                </RecordEditor.Actions>
              </RecordEditor.Header>
              <RecordEditor.IssueToasts />
              <RecordEditor.Content />
            </RecordEditor.Root>
          </RecordEditor.Provider>
        </>
      ) : isImportOpen ? (
        <ImportScreen
          checkExisting={redirectImport.checkExisting}
          collection={collection}
          fieldCopy={redirectImport.fieldCopy}
          fieldKeys={redirectImport.fieldKeys}
          intro={redirectImport.intro}
          noun={redirectImport.noun}
          onClose={() => setIsImportOpen(false)}
          onImport={importRecords}
          title={redirectImport.title}
          transforms={redirectImport.transforms}
        />
      ) : (
        <section aria-label={title} className="flex min-h-0 min-w-0 flex-1 flex-col bg-cms-bg">
          <Toolbar.Root title={title}>
            {selectionMode ? (
              <>
                <Toolbar.SelectionTitle count={selectedRecords.length} />
                <Toolbar.Actions>
                  {selectedRecords.length > 0 ? (
                    <>
                      <Toolbar.ExportSelected onClick={() => exportCsv(selectedRecords)} />
                      <Toolbar.DeleteSelected onClick={() => setPendingDeleteIds(selectedRecords.map((record) => record.id))} />
                      <Toolbar.Separator />
                    </>
                  ) : null}
                  <Toolbar.CancelSelection onClick={toggleSelectionMode} />
                </Toolbar.Actions>
              </>
            ) : (
              <>
                <Toolbar.Title />
                <Toolbar.BrowseActions
                  create={canCreateRecords(collection) ? { label: newLabel, onClick: () => void createRecord() } : null}
                  onExport={() => exportCsv(filteredRecords)}
                  onImport={canCreateRecords(collection) ? () => setIsImportOpen(true) : null}
                  onSearch={(value) => { setSearch(value); setSelectedIds(new Set()); }}
                  onSelect={toggleSelectionMode}
                  search={search}
                />
              </>
            )}
          </Toolbar.Root>
          <RecordTable
            collection={collection}
            hasSearch={Boolean(search.trim())}
            isLoading={isLoading}
            onSelectRecord={selectRecord}
            onToggleSelectAll={(selected) => setSelectedIds(selected ? new Set(filteredRecords.map((record) => record.id)) : new Set())}
            onToggleSelected={toggleSelected}
            records={filteredRecords}
            selectedIds={selectedIds}
            selectionMode={selectionMode}
          />
          <footer className="flex h-7 shrink-0 items-center border-t border-cms-line px-3 text-ui tabular-nums text-cms-subtle">
            {filteredRecords.length === records.length ? `${records.length} records` : `${filteredRecords.length} of ${records.length} records`}
            {collection.id === "redirect-rules" ? <span className="ml-auto">Changes go live on the next rebuild.</span> : null}
          </footer>
        </section>
      )}
      <ConfirmDialog {...discardPageCopy} onConfirm={() => pendingAction?.()} onOpenChange={(next) => { if (!next) setPendingAction(null); }} open={pendingAction !== null} />
      <ConfirmDialog description="These items will be permanently deleted. This cannot be undone." onConfirm={() => { if (pendingDeleteIds) void deleteRecords(pendingDeleteIds); }} onOpenChange={(next) => { if (!next) setPendingDeleteIds(null); }} open={pendingDeleteIds !== null} title={`Delete ${pendingDeleteIds?.length ?? 0} ${pendingDeleteIds?.length === 1 ? newLabel : collection.label.toLowerCase()}?`} />
    </>
  );
}

export function RedirectSettingsView(props: Pick<Props, "collection" | "initialRecordId" | "onDirtyChange" | "onSaved">) {
  return <CollectionSettingsView {...props} downloadName="redirect-rules.csv" newLabel="redirect" title="Redirects" />;
}
