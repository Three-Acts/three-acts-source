/**
 * Tags stay plain comma-separated text in storage (`a, b, c`, as in the
 * seed); editors manage them as tokens through `TagInput`.
 */

/** Splits stored or pasted text on commas and newlines; parts are trimmed and blanks dropped. */
export function parseTags(value: string): string[] {
  return value.split(/[,\n]/).map((tag) => tag.trim()).filter(Boolean);
}

/** The stored form: `a, b, c`. */
export function serializeTags(tags: readonly string[]): string {
  return tags.join(", ");
}

/** Appends `incoming` to `tags`, skipping blanks and case-insensitive duplicates (including within `incoming`). */
export function addTags(tags: readonly string[], incoming: readonly string[]): { tags: string[]; added: string[]; duplicates: string[] } {
  const next = [...tags];
  const seen = new Set(tags.map((tag) => tag.toLocaleLowerCase()));
  const added: string[] = [];
  const duplicates: string[] = [];

  for (const raw of incoming) {
    const tag = raw.trim();
    if (!tag) continue;
    const key = tag.toLocaleLowerCase();
    if (seen.has(key)) {
      duplicates.push(tag);
      continue;
    }
    seen.add(key);
    next.push(tag);
    added.push(tag);
  }

  return { tags: next, added, duplicates };
}
