type Scalar = string | number | boolean;
export type Answer = {
  key: string;
  label: string;
  /** A form can send several answers to one question. */
  value: Scalar | Scalar[];
  optionLabel?: string;
};

const MAX_ANSWERS = 40;
const isScalar = (value: unknown): value is Scalar =>
  typeof value === "string" || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value));
const scalarText = (value: Scalar) => typeof value === "boolean" ? (value ? "Yes" : "No") : String(value);

/** An answer as the visitor gave it: a choice's name, Yes or No, or a list. */
export function answerText({ value, optionLabel }: Pick<Answer, "value" | "optionLabel">): string {
  return optionLabel ?? (Array.isArray(value) ? value.map(scalarText).join(", ") : scalarText(value));
}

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
    !Array.isArray(decoded.fields) || decoded.fields.length > MAX_ANSWERS) return null;

  const keys = new Set<string>();
  const fields: Answer[] = [];
  for (const field of decoded.fields) {
    if (!isRecord(field) || typeof field.key !== "string" || keys.has(field.key) ||
      typeof field.label !== "string" || !field.label.trim() ||
      !(isScalar(field.value) || (Array.isArray(field.value) && field.value.every(isScalar))) ||
      (field.optionLabel !== undefined && typeof field.optionLabel !== "string")) return null;
    keys.add(field.key);
    fields.push({
      key: field.key, label: field.label, value: field.value,
      ...(field.optionLabel === undefined ? {} : { optionLabel: field.optionLabel })
    });
  }

  return { formLabel: decoded.formLabel, fields };
}
