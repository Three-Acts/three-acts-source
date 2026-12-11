import type { CmsCollectionSummary, CmsRecord, ListColumnTone, SitePerson, SitePersonSignInMethod, SitePersonSource, SitePersonStatus } from "../../cms/types";
import { formatDateTime } from "../../lib/format";

export type PeopleFilter = "all" | SitePersonStatus;
export type PeopleSort = "signed-in-desc" | "name-asc" | "joined-desc";

export const peopleFilters: Array<{ id: PeopleFilter; label: string }> = [
  { id: "all", label: "All people" },
  { id: "active", label: "Active" },
  { id: "invited", label: "Invited" },
  { id: "disabled", label: "Disabled" }
];

export const personStatusLabels: Record<SitePersonStatus, string> = { active: "Active", invited: "Invited", disabled: "Disabled" };
export const personStatusTones: Record<SitePersonStatus, ListColumnTone> = { active: "success", invited: "pending", disabled: "neutral" };

/** The table's short form; the detail spells it out. */
export const signInShortLabels: Record<SitePersonSignInMethod, string> = { password: "Email", google: "Google", magic_link: "Magic link" };
export const signInLabels: Record<SitePersonSignInMethod, string> = { password: "Email and password", google: "Google", magic_link: "Magic link" };

export const sourceLabels: Record<SitePersonSource, string> = {
  signed_up: "Signed up on the site",
  checkout: "Created an account at checkout",
  imported: "Imported",
  invited: "Invited by an editor"
};

/**
 * People aren't a registry collection, but they read like one: this
 * description lets the shared table, list pane and CSV export show them.
 */
export const PEOPLE_COLLECTION: CmsCollectionSummary = {
  id: "people",
  label: "People",
  tableName: "people",
  mode: "readonly",
  titleField: "name",
  fields: [
    { key: "name", label: "Name", type: "text" },
    { key: "email", label: "Email", type: "text" },
    { key: "phone", label: "Phone", type: "text" },
    { key: "status", label: "Status", type: "text" },
    { key: "signIn", label: "Sign-in", type: "text" },
    { key: "lastSignedIn", label: "Last signed in", type: "text" },
    { key: "joined", label: "Joined", type: "text" },
    { key: "source", label: "Source", type: "text" }
  ],
  listColumns: [
    { key: "name", label: "Name", width: "minmax(180px, 1.2fr)" },
    { key: "email", label: "Email", width: "minmax(220px, 1.3fr)" },
    { key: "status", label: "Status", width: "140px" },
    { key: "signIn", label: "Sign-in", width: "160px" },
    { key: "lastSignedIn", label: "Last signed in", width: "210px" }
  ],
  count: 0,
  queuedCount: 0
};

/** A person as a table row. */
export function toPersonRecord(person: SitePerson): CmsRecord {
  return {
    id: person.id,
    publishStatus: "published",
    createdAt: person.createdAt,
    modifiedAt: person.lastSignedInAt ?? person.createdAt,
    values: {
      name: person.name,
      email: person.email,
      phone: person.phone ?? "",
      status: personStatusLabels[person.status],
      signIn: person.signInMethod ? signInShortLabels[person.signInMethod] : "—",
      lastSignedIn: person.lastSignedInAt ? formatDateTime(person.lastSignedInAt) : "Never",
      joined: formatDateTime(person.createdAt),
      source: sourceLabels[person.source]
    }
  };
}

const nameCollator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
const time = (value: string | null) => (value ? Date.parse(value) || 0 : 0);

/** The list as the toolbar asks: one status, matching the search (name, email or phone), in order. Never changes the input. */
export function viewPeople(people: readonly SitePerson[], { filter, query, sort }: { filter: PeopleFilter; query: string; sort: PeopleSort }): SitePerson[] {
  const needle = query.trim().toLowerCase();
  const shown = people.filter(
    (person) =>
      (filter === "all" || person.status === filter) &&
      (!needle || [person.name, person.email, person.phone ?? ""].some((value) => value.toLowerCase().includes(needle)))
  );
  return shown.sort((left, right) => {
    if (sort === "name-asc") return nameCollator.compare(left.name, right.name);
    if (sort === "joined-desc") return time(right.createdAt) - time(left.createdAt);
    // Most recently signed in first; people who never have go last, newest account first.
    return time(right.lastSignedInAt) - time(left.lastSignedInAt) || time(right.createdAt) - time(left.createdAt);
  });
}

export function countPeople(people: readonly SitePerson[]): Record<PeopleFilter, number> {
  const counts: Record<PeopleFilter, number> = { all: people.length, active: 0, invited: 0, disabled: 0 };
  for (const person of people) counts[person.status] += 1;
  return counts;
}

/** What the ⋯ menu offers: a reset for password accounts, a fresh invite for invited people. */
export function emailAction(person: SitePerson): "password-reset" | "invite" | null {
  if (person.status === "invited") return "invite";
  if (person.status === "active" && (person.signInMethod === null || person.signInMethod === "password")) return "password-reset";
  return null;
}

export function deletePeopleCopy(people: readonly SitePerson[]): { title: string; description: string; confirmLabel: string } {
  const one = people.length === 1;
  return {
    title: one ? "Delete this person?" : `Delete ${people.length} people?`,
    description: one
      ? "They won’t be able to sign in any more, and their profile is removed. Records other areas keep, such as orders or form submissions, stay where they are."
      : "They won’t be able to sign in any more, and their profiles are removed. Records other areas keep, such as orders or form submissions, stay where they are.",
    confirmLabel: one ? "Delete account" : `Delete ${people.length} accounts`
  };
}
