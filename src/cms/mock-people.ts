import { applyPersonAction, CmsError, customerDataReview, importedPastDate, personImportProblem, reviewCustomer } from "./types";
import type { CmsPeopleAdapter, CmsRecord, CmsRecordValue, SitePerson, SitePersonSignInMethod, SitePersonSource } from "./types";

/**
 * The mock's people are the seeded shop customers with accounts: mostly
 * active, some invited (never signed in), a few disabled; signing in with a
 * password, Google or a magic link. Seeded, so every reload shows the same
 * list (and resets it).
 */
const INVITED_EVERY = 9;
const DISABLED_AT = new Set([7, 38, 71, 104, 132]);

function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const text = (value: CmsRecordValue | undefined) => (typeof value === "string" ? value : "");

export function seedPeople(customers: readonly CmsRecord[]): SitePerson[] {
  const random = seededRandom(20261209);
  // Most recent shoppers first, as they last signed in to check out.
  const ordered = [...customers].sort((left, right) => text(right.values.lastOrderAt).localeCompare(text(left.values.lastOrderAt)));
  return ordered.map((customer, index): SitePerson => {
    const invited = index % INVITED_EVERY === 4;
    const disabled = !invited && DISABLED_AT.has(index);
    const method: SitePersonSignInMethod = random() < 0.6 ? "password" : random() < 0.7 ? "google" : "magic_link";
    const source: SitePersonSource = invited ? (index % 2 === 0 ? "imported" : "invited") : random() < 0.6 ? "checkout" : random() < 0.8 ? "signed_up" : "imported";
    const lastOrderAt = text(customer.values.lastOrderAt);
    return {
      id: `per_${(Math.imul(index + 1, 2654435761) >>> 0).toString(36).padStart(6, "0").slice(-6)}`,
      name: text(customer.values.name) || text(customer.values.email),
      email: text(customer.values.email),
      phone: text(customer.values.phone) || undefined,
      status: invited ? "invited" : disabled ? "disabled" : "active",
      signInMethod: invited ? null : method,
      emailVerified: invited ? false : method === "password" ? random() < 0.85 : true,
      // A shopper signs in to check out, so their last order is a fair last sign-in.
      lastSignedInAt: invited ? null : lastOrderAt || customer.modifiedAt,
      source,
      createdAt: customer.createdAt,
      customerId: customer.id
    };
  });
}

function delay<T>(value: T, ms = 180): Promise<T> {
  return new Promise((resolve) => window.setTimeout(() => resolve(value), ms));
}

const clone = (person: SitePerson): SitePerson => ({ ...person });

/** People over the mock's own customers, read when the list is first asked for. */
export function createMockPeople(records: Record<string, CmsRecord[]>): CmsPeopleAdapter {
  let people: SitePerson[] | null = null;
  const history = new Map<string, NonNullable<SitePerson["accessHistory"]>>();
  let nextImport = 0;
  const all = () => (people ??= seedPeople(records.customers));
  const find = (personId: string) => {
    const person = all().find(({ id }) => id === personId);
    if (!person) throw new CmsError("not_found", "That person no longer has an account.");
    return person;
  };

  return {
    listPeople: () => delay(all().map(clone), 420),
    async getPerson(personId) {
      return delay({ ...find(personId), accessHistory: structuredClone(history.get(personId) ?? []) });
    },
    async reviewCustomerData(query) {
      const customer = reviewCustomer(query, records.customers);
      const orders = records.orders?.filter(({ values }) => {
        if (values.shopCustomerId || values.paymentAttemptId || values.shopOwnershipRequired) return values.shopCustomerId === customer.id;
        return text(values.customerEmail).trim().toLowerCase() === query.email.trim().toLowerCase();
      });
      const accounts = all().map(({ id, customerId, email, status }) => ({ id, customerId, email, disabled: status === "disabled" }));
      return delay(customerDataReview(customer, accounts, records["form-submissions"] ?? null, orders ?? null));
    },
    async deletePerson(personId) {
      find(personId);
      people = all().filter(({ id }) => id !== personId);
      history.delete(personId);
      return delay(undefined, 220);
    },
    async personAction(personId, action) {
      const next = applyPersonAction(find(personId), action);
      people = all().map((person) => (person.id === personId ? next : person));
      if (action === "disable" || action === "enable") {
        const event = { changedAt: new Date().toISOString(), disabled: action === "disable" };
        history.set(personId, [event, ...(history.get(personId) ?? []).slice(0, 49)]);
      }
      const sends = action === "password-reset" || action === "invite";
      return delay({ person: clone(next), ...(sends ? { delivery: "email" as const } : {}) }, sends ? 600 : 240);
    },
    async importPeople(rows) {
      // Checks every row first, then adds the new emails as Invited, as the API does.
      const joinedDates = rows.map((row, index) => {
        const problem = personImportProblem(row);
        if (problem) throw new CmsError("validation", `Import row ${index + 1}: ${problem.message}`);
        const joined = importedPastDate(row.joinedAt);
        if (joined && "problem" in joined) throw new CmsError("validation", `Import row ${index + 1}: Joined ${joined.problem}.`);
        return joined?.iso;
      });
      const taken = new Set(all().map(({ email }) => email.toLowerCase()));
      const added: SitePerson[] = [];
      let skipped = 0;
      for (const [index, row] of rows.entries()) {
        const email = row.email.trim().toLowerCase();
        if (taken.has(email)) {
          skipped += 1;
          continue;
        }
        taken.add(email);
        const id = `per_imp${(nextImport += 1).toString(36)}`;
        const createdAt = joinedDates[index] ?? new Date().toISOString();
        const existing = records.customers.find((customer) => text(customer.values.email).trim().toLowerCase() === email);
        const customerId = existing?.id ?? `customer-${id}`;
        if (!existing) {
          records.customers.push({
            id: customerId, createdAt, modifiedAt: createdAt, publishStatus: "published",
            values: { name: row.name.trim(), email, phone: row.phone?.trim() ?? "" }
          });
        }
        added.push({
          id,
          customerId,
          name: row.name.trim(),
          email,
          ...(row.phone?.trim() ? { phone: row.phone.trim() } : {}),
          status: "invited",
          signInMethod: null,
          emailVerified: null,
          lastSignedInAt: null,
          source: "imported",
          createdAt
        });
      }
      people = [...added, ...all()];
      return delay({ people: added.map(clone), skipped }, 480);
    },
    async invitePeople(ids) {
      const wanted = new Set(ids);
      const sent = all().filter((person) => wanted.has(person.id) && person.status === "invited").length;
      return delay({ sent, delivery: "email" as const }, 700);
    }
  };
}
