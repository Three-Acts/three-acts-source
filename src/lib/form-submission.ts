type Answer = {
  key: string;
  label: string;
  value: string | boolean;
  optionLabel?: string;
};

type SubmissionSnapshot = { formLabel: string; fields: Answer[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Parse persisted history defensively. The API validates new submissions and restores. */
export function parseSubmissionSnapshot(value: unknown): SubmissionSnapshot | null {
  if (typeof value !== "string" || !value || value.length > 65_536) return null;
  let decoded: unknown;
  try {
    decoded = JSON.parse(value);
  } catch {
    return null;
  }
  if (!isRecord(decoded) || typeof decoded.formLabel !== "string" || !decoded.formLabel.trim() ||
    !Array.isArray(decoded.fields) || decoded.fields.length > 16) return null;

  const keys = new Set<string>();
  const fields: Answer[] = [];
  for (const field of decoded.fields) {
    if (!isRecord(field) || typeof field.key !== "string" || keys.has(field.key) ||
      typeof field.label !== "string" || !field.label.trim() ||
      (typeof field.value !== "string" && typeof field.value !== "boolean") ||
      (field.optionLabel !== undefined && typeof field.optionLabel !== "string")) return null;
    keys.add(field.key);
    fields.push({
      key: field.key, label: field.label, value: field.value,
      ...(field.optionLabel === undefined ? {} : { optionLabel: field.optionLabel })
    });
  }

  return { formLabel: decoded.formLabel, fields };
}
