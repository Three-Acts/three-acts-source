/** Names people type become the permanent keys the website's code reads. Nobody has to write one. */

function words(label: string): string[] {
  return label.normalize("NFKD").replace(/\p{M}/gu, "").replace(/['’]/g, "").toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

function firstFree(base: string, max: number, separator: string, available: (candidate: string) => boolean): string {
  for (let count = 1; ; count += 1) {
    const suffix = count === 1 ? "" : separator + count;
    const candidate = base.slice(0, max - suffix.length).replace(/-+$/, "") + suffix;
    if (available(candidate)) return candidate;
  }
}

/** "Opening hours" → `openingHours`. A name without Latin letters falls back to `field`. */
export function fieldKeyFrom(label: string, available: (key: string) => boolean): string {
  const [first = "field", ...rest] = words(label);
  const joined = [first, ...rest.map((word) => word[0].toUpperCase() + word.slice(1))].join("");
  return firstFree(/^[a-z]/.test(joined) ? joined : `field${joined}`, 32, "", available);
}

/** One someone made in Source. The website's own have other IDs. */
export const isCustomCollection = (id: string) => id.startsWith("custom-");

/** "Team members" → `custom-team-members`. */
export function customIdFrom(label: string, max: number, available: (id: string) => boolean): string {
  const slug = words(label).join("-") || "untitled";
  return firstFree(`custom-${/^[a-z]/.test(slug) ? slug : `item-${slug}`}`, max, "-", available);
}

/** "In stock" → `in-stock`. */
export function choiceValueFrom(label: string, available: (value: string) => boolean): string {
  return firstFree(words(label).join("-") || "choice", 40, "-", available);
}

export type Choice = { value: string; label: string };
export const MAX_CHOICES = 24;
export const MAX_LABEL = 80;

export const isOneLine = (text: string) => !/[\p{Cc}\u2028\u2029]/u.test(text);

/** What's wrong with a name, or undefined. The API applies the same limits. */
export function labelProblem(label: string, missing: string): string | undefined {
  if (!label.trim()) return missing;
  if (label.length > MAX_LABEL) return `Use up to ${MAX_LABEL} characters.`;
  if (!isOneLine(label)) return "Use a single line.";
}

const sameName = (label: string) => label.trim().toLowerCase();

/** Whether a name was added or changed. Saved names may predate a rule, so they're left alone until someone edits them. */
export const isRenamed = (label: string, saved: { label: string } | undefined) => !saved || sameName(label) !== sameName(saved.label);

/** The new or renamed entries whose name is already used. */
export function repeatedNames<Entry extends { label: string }>(entries: readonly Entry[], renamed: (entry: Entry) => boolean, reserved: readonly string[] = []): Set<Entry> {
  const taken = new Set([...reserved.map(sameName), ...entries.filter((entry) => !renamed(entry)).map(({ label }) => sameName(label))]);
  return new Set(entries.filter((entry) => {
    if (!renamed(entry)) return false;
    const name = sameName(entry.label);
    const repeated = taken.has(name);
    taken.add(name);
    return repeated;
  }));
}

/**
 * What's wrong with a field's choices, by place: `<place>.options` for the
 * whole list, or `<place>.options.<index>` for one choice.
 */
export function choiceProblems(place: string, choices: readonly Choice[] = [], saved: readonly Choice[] = []): Record<string, string> {
  if (!choices.length) return { [`${place}.options`]: "Add at least one choice." };
  if (choices.length > MAX_CHOICES) return { [`${place}.options`]: `Use up to ${MAX_CHOICES} choices.` };
  const keeps = new Set(saved.map(({ value }) => value));
  const names = new Set<string>();
  const problems: Record<string, string> = {};
  for (const [index, { label, value }] of choices.entries()) {
    const name = sameName(label);
    const problem = labelProblem(label, keeps.has(value) ? "Enter a name for this choice." : "Enter a choice or remove it.") ??
      (names.has(name) ? "This choice is already in the list." : undefined);
    if (problem) problems[`${place}.options.${index}`] = problem;
    names.add(name);
  }
  return problems;
}
