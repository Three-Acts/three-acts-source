import { useRef, useState } from "react";
import { ApiRequestError } from "@three-acts/sdk";
import { useCmsConnection } from "../../cms/backend-context";
import { canEdit, displayValue, liveChange, type LiveItem } from "../../cms/live-values";
import { cn } from "../../lib/class-names";
import { Button, columnHeaderClass, FormField, Input, Modal, ScrollArea, Textarea, useToast } from "../atoms";
import { Toggle } from "../atoms/editor";
import { SiteList, SiteListTools } from "./site-list";

type Values = { configured: boolean; items: LiveItem[] };
const filters = [
  { value: "all", label: "All values" },
  { value: "capacity", label: "With capacity" },
  { value: "editable", label: "Can edit" }
];
const row = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 @lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(6rem,0.7fr)_4rem]";

export function LiveValues() {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [editing, setEditing] = useState<LiveItem>();
  const toast = useToast();
  return (
    <SiteList<Values> name="Live values" path="/cms/live">
      {({ items }, reload, denied, loading) => {
        const matches = items.filter(item => item.label.toLowerCase().includes(query.trim().toLowerCase()) &&
          (filter !== "editable" || canEdit(item)) && (filter !== "capacity" || item.capacity !== null));
        return (
          <>
            <SiteListTools
              count={matches.length === 1 ? "1 value" : `${matches.length} values`} filterLabel="Filter live values"
              label="Search by name" loading={loading} options={filters} query={query} reload={reload} status={filter}
              onQuery={setQuery} onStatus={setFilter}
            />
            <ScrollArea className="min-h-0 flex-1">
              {matches.length ? (
                <div aria-label="Live values" className="@container" role="table">
                  <div className={cn(columnHeaderClass, row, "@max-lg:sr-only")} role="row">
                    <span role="columnheader">Name</span>
                    <span role="columnheader">Value</span>
                    <span role="columnheader">Available</span>
                    <span role="columnheader"><span className="sr-only">Actions</span></span>
                  </div>
                  {matches.map(item => (
                    <div className={cn(row, "min-h-10 border-b border-cms-line py-2 text-ui text-cms-muted")} key={item.key} role="row">
                      <span className="wrap-anywhere font-medium text-cms-text" role="cell">{item.label}</span>
                      <span className="wrap-anywhere whitespace-pre-wrap tabular-nums @max-lg:col-span-2 @max-lg:row-start-2" role="cell">{displayValue(item.value, item.redacted)}</span>
                      <span className="wrap-anywhere tabular-nums @max-lg:col-span-2 @max-lg:row-start-3" role="cell">
                        {item.capacity === null ? <span className="@max-lg:hidden">—</span> : (
                          <><span aria-hidden="true" className="@lg:hidden">Available · </span>{item.available} of {item.capacity}</>
                        )}
                      </span>
                      <span className="flex justify-end @max-lg:col-start-2 @max-lg:row-start-1" role="cell">
                        {canEdit(item) ? (
                          <Button aria-label={`Edit ${item.label}`} disabled={loading} focusableWhenDisabled onClick={() => setEditing(item)}>Edit</Button>
                        ) : <span>Read only</span>}
                      </span>
                    </div>
                  ))}
                </div>
              ) : <p role="status" className="m-0 p-6 text-center text-ui text-cms-muted">No values match this search or filter.</p>}
            </ScrollArea>
            {editing ? (
              <EditValue item={editing} onClose={() => setEditing(undefined)} onDenied={denied} onReload={saved => {
                setEditing(undefined);
                if (saved) toast.push({ tone: "success", title: "Live value updated", duration: 4000 });
                reload();
              }} />
            ) : null}
          </>
        );
      }}
    </SiteList>
  );
}

function EditValue({ item, onClose, onDenied, onReload }: {
  item: LiveItem; onClose: () => void; onDenied: () => void; onReload: (saved: boolean) => void;
}) {
  const { apiFetch } = useCmsConnection();
  const [input, setInput] = useState(() => typeof item.value === "object" ? "" : String(item.value ?? ""));
  const [capacity, setCapacity] = useState(String(item.capacity ?? ""));
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const [failure, setFailure] = useState("");
  const { error, patch } = liveChange(item, input, capacity);
  const disabled = saving || Boolean(failure);
  async function save() {
    if (!patch || submitting.current || disabled) return;
    submitting.current = true;
    setSaving(true);
    try {
      await apiFetch("/cms/live", { method: "PATCH", body: JSON.stringify(patch) });
      onReload(true);
    } catch (cause) {
      const status = cause instanceof ApiRequestError ? cause.status : undefined;
      if (status === 401 || status === 403) return onDenied();
      setFailure(status === 409 || status === 404 ? "Availability or details changed. Reload before editing again."
        : "We couldn’t confirm the change. Reload to check the latest value.");
      setSaving(false);
      submitting.current = false;
    }
  }
  return (
    <Modal open title={item.label} onClose={() => { if (!saving) onClose(); }}
      footer={failure ? <Button onClick={() => onReload(false)}>Reload values</Button> : (
        <>
          <Button disabled={saving} onClick={onClose}>Cancel</Button>
          <Button disabled={!patch || saving} focusableWhenDisabled onClick={() => void save()} variant="primary">{saving ? "Saving…" : "Save changes"}</Button>
        </>
      )}>
      <p className="mt-0 mb-4 text-cms-muted">Changes take effect on the website as soon as you save.</p>
      {typeof item.value === "string" ? <FormField label="Value"><Textarea disabled={disabled} maxLength={4096} rows={3} value={input} onChange={e => setInput(e.currentTarget.value)} /></FormField> : null}
      {typeof item.value === "number" ? <FormField label="Value"><Input disabled={disabled} inputMode="decimal" value={input} onValueChange={setInput} /></FormField> : null}
      {typeof item.value === "boolean" ? <div className="mb-4"><Toggle label="Enabled" disabled={disabled} checked={input === "true"} onChange={checked => setInput(String(checked))} /></div> : null}
      {item.capacity !== null ? (
        <FormField label="Total capacity" description={`${item.capacity - (item.available ?? 0)} already reserved`}>
          <Input inputMode="numeric" disabled={disabled} value={capacity} onValueChange={setCapacity} />
        </FormField>
      ) : null}
      {error || failure ? <p role="alert" className="m-0 text-cms-danger">{failure || error}</p> : null}
    </Modal>
  );
}
