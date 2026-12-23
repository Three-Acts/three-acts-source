import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  moveValue,
  parseImageGallery,
  parseImageValue,
  parseMultipleValue,
  parseObjectValue,
  serializeImageGallery,
  type AssetField,
  type CmsField,
  type CmsRecordValue,
  type FileField,
  type ImageField,
  type ImageGalleryField,
  type LinkField,
  type VideoField
} from "../../cms/types";
import { assertShowableImage, getImageDimensions } from "../../lib/image-dimensions";
import { useCmsBackend } from "../../cms/backend-context";
import { describeUploadError } from "../../cms/errors";
import { FormField, ListField, ListFieldCell, ListFieldEmpty, ListFieldFooter, ListFieldRow, rememberAssetMeta, useToast, type ListColumn } from "../atoms";
import { useSortable } from "../atoms/use-sortable";
import { FieldControl, type FieldControlProps } from "./field-control";
import { ListCell } from "./list-cells";
import { cellWidth, invalidCell } from "./list-field-model";

function emptyValue(field: CmsField): CmsRecordValue {
  if (field.type === "object") return JSON.stringify({ id: crypto.randomUUID(), values: {} });
  return field.type === "boolean" ? false : "";
}

function hasValue(value: CmsRecordValue): boolean {
  return value !== "" && value !== null && value !== undefined;
}

function asItems(field: CmsField, value: CmsRecordValue): CmsRecordValue[] {
  if (field.cardinality === "multiple") return parseMultipleValue(value);
  return hasValue(value) ? [value] : [];
}

function parseLiveItems(field: CmsField, value: CmsRecordValue | undefined): CmsRecordValue[] {
  if (value === undefined) return [];
  return asItems(field, value);
}

type UploadField = AssetField | ImageField | VideoField | FileField | LinkField;
/** Where focus goes once the list re-renders: a row's first (or a given) cell, a remove button, or Add. */
type PendingFocus = { kind: "cell"; index: number; column?: number } | { kind: "remove"; index: number } | { kind: "add" };

/**
 * Objects and lists (Figma ListField): a table whose rows are the items and
 * whose columns are an object's fields, or a grouped list of single values.
 * A single object is a list with a maximum of one.
 */
export function StructuredControl(props: FieldControlProps) {
  const { collectionId, field, label = field.label, liveValue, onUpdateValue, readOnly, recordId, schemaPath = field.key, value } = props;
  const { storage } = useCmsBackend();
  const toast = useToast();
  // The cell (item identity and child key) whose upload is in flight.
  const [uploading, setUploading] = useState<{ recordId: string; target: string } | null>(null);
  const busy = uploading?.recordId === recordId;
  const scopeRef = useRef({ recordId, active: true });
  const latestRef = useRef({ recordId, value });
  const pendingFocus = useRef<PendingFocus | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    latestRef.current = { recordId, value };
  }, [recordId, value]);

  useLayoutEffect(() => {
    const scope = { recordId, active: true };
    scopeRef.current = scope;
    return () => { scope.active = false; };
  }, [recordId]);

  const { items, liveItems, parseError } = useMemo(() => {
    try {
      return { items: asItems(field, value), liveItems: parseLiveItems(field, liveValue), parseError: "" };
    } catch (cause) {
      return { items: [] as CmsRecordValue[], liveItems: [] as CmsRecordValue[], parseError: cause instanceof Error ? cause.message : String(cause) };
    }
  }, [field, liveValue, value]);

  const multiple = field.cardinality === "multiple";
  const isObject = field.type === "object";
  const itemField = multiple ? { ...field, cardinality: "single" as const, required: field.itemRequired } : field;
  const maxItems = multiple ? field.maxItems : 1;
  const editable = !readOnly && !parseError;
  const change = (next: CmsRecordValue[]) => {
    onUpdateValue(field.key, multiple ? JSON.stringify(next) : next[0] ?? "");
  };
  const rowName = (index: number) => `${field.label} row ${index + 1}`;
  /** Focus `target` once the new list renders; dropped if the change doesn't land. */
  const changeAndFocus = (next: CmsRecordValue[], target: PendingFocus) => {
    pendingFocus.current = target;
    change(next);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (pendingFocus.current === target) pendingFocus.current = null;
    }));
  };
  const sortable = useSortable({ items, onMove: (from, to) => change(moveValue(items, from, to)), disabled: !editable || busy || items.length < 2, rowLabel: rowName });

  // Runs once the list settles: after an upload, its cell is back.
  useEffect(() => {
    const target = pendingFocus.current;
    if (target === null || busy) return;
    pendingFocus.current = null;
    const frame = requestAnimationFrame(() => {
      const rowsElement = sortable.rootRef.current;
      // Someone moved on (e.g. to another field during an upload): leave focus there.
      const active = document.activeElement;
      if (active && active !== document.body && !rowsElement?.closest("[data-list-field]")?.contains(active)) return;
      const rows = rowsElement?.querySelectorAll<HTMLElement>(":scope > [data-sort-row]");
      const row = target.kind === "add" ? undefined : rows?.[target.index];
      const cell = target.kind === "cell" && target.column !== undefined ? row?.querySelectorAll<HTMLElement>(":scope > [role=cell]")[target.column + (editable ? 1 : 0)] : undefined;
      const control = target.kind === "cell"
        ? (cell ?? row)?.querySelector<HTMLElement>(`${cell ? "" : "[role=cell]:not(:first-child) "}:is(input:not([type=file]), button):not(:disabled)`)
        : target.kind === "remove" ? row?.querySelector<HTMLElement>("[role=cell]:last-child button") : undefined;
      (control ?? addRef.current)?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [busy, editable, items, sortable.rootRef]);

  async function upload(uploadField: UploadField, file: File, path: string, previousValue: CmsRecordValue): Promise<CmsRecordValue> {
    if (!collectionId) throw new Error("Collection unavailable for upload.");
    if (uploadField.type === "image") await assertShowableImage(file);
    const [result, dimensions] = await Promise.all([
      storage.uploadAsset(collectionId, path, file),
      uploadField.type === "image" ? getImageDimensions(file) : Promise.resolve(null)
    ]);
    if (uploadField.type === "asset") {
      rememberAssetMeta(result.url, { fileName: result.fileName, size: result.size });
      return result.url;
    }
    const metadata = {
      fileName: result.fileName,
      size: result.size,
      contentType: file.type,
      ...(dimensions ?? {}),
      ...(uploadField.type === "image" ? { alt: parseImageValue(previousValue)?.alt } : {})
    };
    return JSON.stringify(uploadField.type === "link"
      ? { type: "file", href: result.url, ...metadata }
      : { src: result.url, ...metadata });
  }

  async function runUpload(target: string, files: File[], task: () => Promise<CmsRecordValue>, commit: (next: CmsRecordValue) => void) {
    const label = files.length === 1 ? `"${files[0].name}"` : `${files.length} images`;
    if (props.onTrackUpload) await props.onTrackUpload(field.key, label, () => addUpload(target, task, commit));
    else await addUpload(target, task, commit);
  }

  /** Uploads and puts the result in its cell; false when it could not be put there. */
  async function addUpload(target: string, task: () => Promise<CmsRecordValue>, commit: (next: CmsRecordValue) => void): Promise<boolean> {
    const scope = scopeRef.current;
    const source = latestRef.current;
    setUploading({ recordId: source.recordId, target });
    try {
      const next = await task();
      // The list can't change while it uploads (it is locked), so an unchanged
      // value means the item and its position are still the ones uploaded to.
      if (scope.active && scopeRef.current === scope && latestRef.current.recordId === source.recordId && latestRef.current.value === source.value) {
        commit(next);
        return true;
      }
      return false;
    } catch (cause) {
      // Once this control is gone, the session is the one left to report it.
      if (!scope.active || scopeRef.current !== scope) throw cause;
      toast.push({ tone: "error", title: "Couldn’t upload the file.", description: describeUploadError(cause) });
      return true;
    } finally {
      if (scope.active && scopeRef.current === scope) setUploading((current) => current?.recordId === source.recordId ? null : current);
    }
  }

  const childFields = isObject ? field.fields : [itemField];
  const columns: ListColumn[] = childFields.map((child) => ({ key: child.key, label: child.label, width: cellWidth(child) }));
  const invalid = invalidCell(field, props.error);

  if (parseError) {
    return (
      <FormField error={props.error} description={field.helpText} label={label} required={!readOnly && field.required}>
        <p className="m-0 text-ui text-cms-danger" role="alert">{parseError} The saved value was kept.</p>
      </FormField>
    );
  }

  return (
    <FormField error={props.error} description={field.helpText} label={label} required={!readOnly && field.required}>
      <span aria-live="polite" className="sr-only" role="status">{sortable.announcement}</span>
      <ListField
        actions={editable}
        columns={columns}
        footer={editable ? (
          <ListFieldFooter
            addAriaLabel={`Add item to ${field.label}`}
            addDisabled={busy}
            addRef={addRef}
            count={items.length}
            maxItems={maxItems}
            onAdd={() => changeAndFocus([...items, emptyValue(itemField)], { kind: "cell", index: items.length })}
          />
        ) : undefined}
        header={isObject}
        label={field.label}
        rowsRef={sortable.rootRef}
      >
        {items.length === 0 ? <ListFieldEmpty /> : items.map((raw, index) => {
          const drag = sortable.drag;
          const rowProps = {
            dragging: drag?.from === index,
            dropTarget: drag && drag.to === index && drag.from !== index ? (drag.to < drag.from ? "before" as const : "after" as const) : undefined,
            handleProps: editable ? sortable.handleProps(index) : undefined,
            onRemove: editable ? () => {
              const after = items.filter((_, itemIndex) => itemIndex !== index);
              changeAndFocus(after, after.length ? { kind: "remove", index: Math.min(index, after.length - 1) } : { kind: "add" });
            } : undefined,
            removeDisabled: busy,
            removeLabel: `Remove ${rowName(index)}`
          };
          let object = null;
          if (isObject) {
            let problem = "";
            try {
              object = parseObjectValue(raw);
              if (!object) problem = "This item is empty.";
            } catch (cause) {
              problem = cause instanceof Error ? cause.message : String(cause);
            }
            // Still a row, so it can be moved or removed and rows after it keep their positions.
            if (!object) {
              return (
                <ListFieldRow key={`invalid-${index}`} {...rowProps}>
                  <ListFieldCell span={Math.max(1, columns.length)}>
                    <span className="truncate text-cms-danger" title={problem}>Item {index + 1} can’t be shown: {problem} The saved value was kept.</span>
                  </ListFieldCell>
                </ListFieldRow>
              );
            }
          }

          const identity = object?.id ?? `${recordId}-${field.key}-${index}`;
          let liveObject = null;
          if (object) {
            try { liveObject = liveItems.map(parseObjectValue).find((candidate) => candidate?.id === object?.id) ?? null; }
            catch { /* A corrupt live value must not make the working copy uneditable. */ }
          }
          const children = object && field.type === "object"
            ? field.fields.map((child) => ({ field: child, value: object!.values[child.key], live: liveObject?.values[child.key] }))
            : [{ field: itemField, value: raw, live: liveItems[index] }];
          return (
            <ListFieldRow key={object ? `object:${object.id}` : `position:${index}`} {...rowProps}>
              {children.map(({ field: child, value: childValue, live: childLive }, column) => {
                const path = object ? `${schemaPath}.${child.key}` : schemaPath;
                const itemValue = childValue ?? "";
                const target = `${identity}:${child.key}`;
                const commit = (next: CmsRecordValue) => {
                  if (object) {
                    const current = parseObjectValue(raw);
                    if (!current) return;
                    change(items.map((item, itemIndex) => itemIndex === index
                      ? JSON.stringify({ ...current, values: { ...current.values, [child.key]: next } })
                      : item));
                  } else {
                    change(items.map((item, itemIndex) => itemIndex === index ? next : item));
                  }
                };
                const uploadCurrent = (uploadField: UploadField, file: File) => {
                  void runUpload(target, [file], () => upload(uploadField, file, path, itemValue), commit);
                };
                const cellLabel = isObject ? `${child.label}, row ${index + 1}` : `${field.label} ${index + 1}`;
                const childProps: FieldControlProps = {
                  ...props,
                  // Group validation is displayed once on the owning field.
                  error: undefined,
                  // So is the item's label: a cell is named by its column.
                  label: undefined,
                  collectionId,
                  schemaPath: path,
                  references: undefined,
                  slugFromTitle: undefined,
                  field: child,
                  fields: object && field.type === "object" ? field.fields : props.fields,
                  liveValue: childLive,
                  onUpdateValue: (_key, next) => commit(next),
                  readOnly: Boolean(readOnly || busy),
                  recordId: `${recordId}-${identity}`,
                  uploadingField: uploading?.target === target ? child.key : null,
                  value: itemValue,
                  onAssetUpload: (uploadField, file) => uploadCurrent(uploadField, file),
                  onGalleryUpload: (_galleryField: ImageGalleryField, files) => {
                    void runUpload(target, files, async () => {
                      const additions = await Promise.all(files.map(async (file) =>
                        JSON.parse(String(await upload({ ...child, type: "image" } as ImageField, file, path, itemValue)))
                      ));
                      return serializeImageGallery([...parseImageGallery(itemValue), ...additions]);
                    }, commit);
                  },
                  onGalleryItemUpload: (_galleryField: ImageGalleryField, itemIndex, file) => {
                    void runUpload(target, [file], async () => {
                      const gallery = parseImageGallery(itemValue);
                      gallery[itemIndex] = JSON.parse(String(await upload({ ...child, type: "image" } as ImageField, file, path, itemValue)));
                      return serializeImageGallery(gallery);
                    }, commit);
                  }
                };
                return (
                  <ListCell
                    field={child}
                    invalid={invalid?.index === index && (invalid.key === null || invalid.key === child.key) ? props.error : undefined}
                    key={child.key}
                    label={cellLabel}
                    onChange={commit}
                    onImageFile={(file) => uploadCurrent(child as ImageField, file)}
                    onKeepFocus={() => { pendingFocus.current = { kind: "cell", index, column }; }}
                    readOnly={Boolean(readOnly || busy)}
                    renderEditor={() => <FieldControl {...childProps} />}
                    uploading={uploading?.target === target}
                    value={childValue}
                  />
                );
              })}
            </ListFieldRow>
          );
        })}
      </ListField>
    </FormField>
  );
}
