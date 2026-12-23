import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { Menu } from "@base-ui/react/menu";
import { LinkSimpleIcon, PlusIcon } from "@phosphor-icons/react";
import { moveValue, parseMultipleValue, type CmsRecordValue, type ReferenceField } from "../../cms/types";
import { singularize } from "../../lib/format";
import { Button, FormField, ListField, ListFieldCell, ListFieldEmpty, ListFieldFooter, ListFieldRow, MenuItem, MenuPopup, menuLabelClass, useToast } from "../atoms";
import { useSortable } from "../atoms/use-sortable";
import { ReferenceStatus } from "./reference-status";
import { useReferenceChoices } from "./use-reference-choices";

type MultiReferenceControlProps = {
  field: ReferenceField;
  /** The visible label; the field's name by default. */
  label?: ReactNode;
  value: CmsRecordValue;
  onChange: (value: string) => void;
  error?: string;
  readOnly?: boolean;
};

function parseIds(value: CmsRecordValue): { ids: string[]; error: string } {
  try {
    const parsed = parseMultipleValue(value);
    if (parsed.some((item) => typeof item !== "string")) {
      return { ids: [], error: "Saved references must be a list of item IDs." };
    }
    return { ids: parsed as string[], error: "" };
  } catch (cause) {
    return { ids: [], error: cause instanceof Error ? cause.message : String(cause) };
  }
}

/** "Add service" for a list of Services: the linked collection's name, else the field's, else "Add item". */
function addLabel(...labels: Array<string | undefined>): string {
  for (const label of labels) {
    if (!label) continue;
    const singular = singularize(label);
    if (singular !== label) return `Add ${singular.toLowerCase()}`;
  }
  return "Add item";
}

type PendingFocus = { kind: "remove"; index: number } | { kind: "add" };

/**
 * Ordered references (Figma ReferenceList): a purple list of linked records,
 * each with a handle to reorder, its title and publish status, and remove.
 * Add opens a menu of the records not yet linked. Stored as a JSON array of
 * record IDs.
 */
export function MultiReferenceControl({ error, field, label = field.label, onChange, readOnly, value }: MultiReferenceControlProps) {
  const parsed = useMemo(() => parseIds(value), [value]);
  const { choices, collectionLabel, error: loadError, loading, retry } = useReferenceChoices(field.collectionId);
  const ids = parsed.ids;
  const editable = !readOnly && !parsed.error;
  const byId = new Map(choices.map((choice) => [choice.value, choice]));
  // Until titles load, rows are named by position rather than by a raw ID.
  const titleOf = (index: number) => byId.get(ids[index])?.label ?? (loading || loadError ? `${field.label} item ${index + 1}` : ids[index]);
  const available = choices.filter((choice) => !ids.includes(choice.value));
  const full = field.maxItems !== undefined && ids.length >= field.maxItems;
  const addRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<PendingFocus | null>(null);
  const toast = useToast();

  const update = (next: string[]) => onChange(JSON.stringify(next));
  const sortable = useSortable({ items: ids, onMove: (from, to) => update(moveValue(ids, from, to)), disabled: !editable || ids.length < 2, rowLabel: titleOf });
  /** Focus `target` once the new list renders; dropped if the change doesn't land. */
  const updateAndFocus = (next: string[], target: PendingFocus) => {
    pendingFocus.current = target;
    update(next);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (pendingFocus.current === target) pendingFocus.current = null;
    }));
  };

  // A failed load is a toast, with the retry the Add menu also offers (it is off at the maximum).
  useEffect(() => {
    if (!loadError) return;
    toast.push({ tone: "error", title: `Couldn’t load ${field.label.toLowerCase()}.`, description: loadError, actions: [{ label: "Try again", onClick: retry }] });
    // One toast per failure; `retry` and `toast` change identity each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadError]);

  useEffect(() => {
    const target = pendingFocus.current;
    if (target === null) return;
    pendingFocus.current = null;
    const frame = requestAnimationFrame(() => {
      const row = target.kind === "remove" ? sortable.rootRef.current?.querySelectorAll<HTMLElement>(":scope > [data-sort-row]")[target.index] : undefined;
      const remove = row?.querySelector<HTMLElement>("[role=cell]:last-child button");
      const add = addRef.current && !addRef.current.disabled ? addRef.current : null;
      (remove ?? add ?? sortable.rootRef.current?.querySelector<HTMLElement>(":scope > [data-sort-row]:last-child [role=cell]:last-child button"))?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [ids, sortable.rootRef]);

  if (parsed.error) {
    return (
      <FormField description={field.helpText} error={error} label={label} required={!readOnly && field.required}>
        <p className="m-0 text-ui text-cms-danger" role="alert">{parsed.error} The saved value was kept.</p>
      </FormField>
    );
  }

  const addMenu = (
    <Menu.Root>
      <Menu.Trigger disabled={full} ref={addRef} render={<Button variant="ghost" />}>
        <PlusIcon aria-hidden="true" size={13} /> {addLabel(loading || loadError ? undefined : collectionLabel, field.label)}
      </Menu.Trigger>
      <MenuPopup align="start" className="max-h-[min(18rem,var(--available-height))] w-72">
        <Menu.Group>
          <Menu.GroupLabel className={menuLabelClass}>{collectionLabel}</Menu.GroupLabel>
          {loading ? <MenuItem disabled>Loading choices…</MenuItem>
            : loadError ? <MenuItem closeOnClick={false} onClick={retry}>Couldn’t load choices. Try again</MenuItem>
            : available.length === 0 ? <MenuItem disabled>{choices.length ? "Everything is already added" : "Nothing to add yet"}</MenuItem>
            : available.map((choice) => (
              <MenuItem
                icon={<LinkSimpleIcon aria-hidden="true" className="text-cms-connection" size={13} />}
                key={choice.value}
                onClick={() => {
                  const next = [...ids, choice.value];
                  // At the maximum Add is off; focus the new row instead.
                  updateAndFocus(next, field.maxItems !== undefined && next.length >= field.maxItems ? { kind: "remove", index: next.length - 1 } : { kind: "add" });
                }}
              >
                <span className="min-w-0 flex-1 truncate">{choice.label}</span>
                {choice.status ? <ReferenceStatus live={choice.live} status={choice.status} /> : null}
              </MenuItem>
            ))}
        </Menu.Group>
      </MenuPopup>
    </Menu.Root>
  );

  return (
    <FormField description={field.helpText} error={error} label={label} required={!readOnly && field.required}>
      <span aria-live="polite" className="sr-only" role="status">{sortable.announcement}</span>
      <ListField
        actions={editable}
        columns={[{ key: "record", label: field.label, width: "fill" }]}
        footer={editable ? <ListFieldFooter add={addMenu} count={ids.length} maxItems={field.maxItems} /> : undefined}
        header={false}
        label={field.label}
        rowsRef={sortable.rootRef}
        tone="connection"
      >
        {ids.length === 0 ? <ListFieldEmpty tone="connection" /> : ids.map((id, index) => {
          const choice = byId.get(id);
          const drag = sortable.drag;
          // Imported data can link one record twice: keep both rows apart.
          const occurrence = ids.slice(0, index).filter((other) => other === id).length;
          return (
            <ListFieldRow
              dragging={drag?.from === index}
              dropTarget={drag && drag.to === index && drag.from !== index ? (drag.to < drag.from ? "before" : "after") : undefined}
              handleProps={editable ? sortable.handleProps(index) : undefined}
              key={`${id}#${occurrence}`}
              onRemove={editable ? () => {
                const next = ids.filter((_, itemIndex) => itemIndex !== index);
                updateAndFocus(next, next.length ? { kind: "remove", index: Math.min(index, next.length - 1) } : { kind: "add" });
              } : undefined}
              removeLabel={`Remove ${titleOf(index)}`}
              tone="connection"
            >
              <ListFieldCell>
                <LinkSimpleIcon aria-hidden="true" className="shrink-0 text-cms-connection" size={13} />
                {loading ? <span className="min-w-0 flex-1 truncate text-cms-subtle">Loading…</span>
                  : <span className="min-w-0 flex-1 truncate">{byId.get(id)?.label ?? id}</span>}
                {choice?.status ? <ReferenceStatus live={choice.live} status={choice.status} />
                  : !loading && !loadError && !choice ? <span className="shrink-0 text-ui text-cms-draft" title="This linked record is unavailable. Its ID has been kept; remove it when ready.">Unavailable</span>
                  : null}
              </ListFieldCell>
            </ListFieldRow>
          );
        })}
      </ListField>
    </FormField>
  );
}
