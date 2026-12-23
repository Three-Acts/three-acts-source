// All stored datetime values are ISO 8601 UTC strings (with a trailing "Z") or "".

export function formatDateTime(value: string, { dateOnly = false }: { dateOnly?: boolean } = {}): string {
  if (!value) {
    return "";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    // Unparseable input (e.g. a bad import). Show the raw value rather than
    // letting Intl.DateTimeFormat throw a RangeError and white-screen the table.
    return value;
  }

  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
    ...(dateOnly ? {} : { hour: "numeric", minute: "2-digit" })
  }).format(date);
}

/** Local wall-clock "YYYY-MM-DDTHH:mm" for an <input type="datetime-local">. */
export function toDateTimeLocal(iso: string): string {
  if (!iso) {
    return "";
  }

  const date = new Date(iso);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const pad = (part: number) => String(part).padStart(2, "0");

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Inverse of toDateTimeLocal: a local "YYYY-MM-DDTHH:mm[:ss]" string to a UTC ISO string. */
export function fromDateTimeLocal(local: string): string {
  if (!local) {
    return "";
  }

  const date = new Date(local);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toISOString();
}

/** Best-effort import coercion: parses if it can, otherwise keeps the original text so the editor can surface it. */
export function normalizeDateTime(value: unknown): string {
  if (value === null || value === undefined || value === "") {
    return "";
  }

  const text = String(value);
  const trimmed = text.trim();

  if (!trimmed) {
    return "";
  }

  const parsed = Date.parse(trimmed);

  return Number.isNaN(parsed) ? text : new Date(parsed).toISOString();
}

/** A name inside a sentence: “Article categories” reads “article categories”, and “FAQs” stays. */
export const inSentence = (label: string) => label.replace(/(?<![\p{L}\p{N}])\p{Lu}(?![\p{L}\p{N}]*\p{Lu})/gu, (letter) => letter.toLowerCase());

/** What a collection's records are called in counts: "1 article", "12 submissions" (form submissions are just submissions). */
export function recordNoun(collection: { id: string; label: string }, count: number): string {
  const plural = inSentence(collection.id === "form-submissions" ? "Submissions" : collection.label);
  return count === 1 ? singularize(plural) : plural;
}

export function singularize(label: string) {
  if (label.endsWith("ies")) return `${label.slice(0, -3)}y`;
  return label.endsWith("s") ? label.slice(0, -1) : label;
}

/** A website address as people say it: "cedarhouse.example", without the scheme, path or www. */
export function websiteHost(siteUrl: string): string {
  try {
    return new URL(siteUrl).host.replace(/^www\./, "");
  } catch {
    return siteUrl;
  }
}

/** Up to two initials: the first letters of the first and last words. */
export function initials(name: string): string {
  const words = name.trim().split(/[\s@._-]+/).filter((word) => /\p{L}|\p{N}/u.test(word));
  if (!words.length) return "?";
  const first = Array.from(words[0])[0] ?? "";
  const last = words.length > 1 ? Array.from(words[words.length - 1])[0] ?? "" : "";
  return (first + last).toUpperCase();
}

/** An invitation's initials, from the email before the @: "priya@…" is PR, "sam.lee@…" is SL. */
export function emailInitials(email: string): string {
  const local = email.split("@")[0] ?? "";
  const words = local.split(/[._+-]+/).filter(Boolean);
  if (words.length > 1) return initials(words.join(" "));
  return Array.from(local).slice(0, 2).join("").toUpperCase() || "?";
}
