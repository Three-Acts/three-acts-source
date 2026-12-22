/** Whether any of the terms contains what was typed in a search field. Nothing typed matches everything. */
export function matchesQuery(query: string, ...terms: (string | undefined)[]): boolean {
  const needle = query.trim().toLowerCase();
  return !needle || terms.some((term) => term?.toLowerCase().includes(needle));
}
