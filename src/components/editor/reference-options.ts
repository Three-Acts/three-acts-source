import type { CmsCollection, CmsRecord } from "../../cms/types";

/** Keep the wire value intact while presenting the target record's name. */
export function referenceOptions(collection: CmsCollection, records: CmsRecord[], valueField?: string) {
  const seen = new Set<string>();
  const options: Array<{ label: string; value: string }> = [];

  for (const record of records) {
    const value = String(valueField && valueField !== "$id" ? record.values[valueField] ?? "" : record.id);
    if (!value.trim() || seen.has(value)) continue;
    seen.add(value);
    const title = record.values[collection.titleField ?? "name"];
    options.push({ value, label: String(title || value) });
  }

  return options.sort((a, b) => a.label.localeCompare(b.label) || a.value.localeCompare(b.value));
}
