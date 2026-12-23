import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { collectionRegistry } from "@three-acts/authoring/cms";
import type { CmsCollectionSummary, CmsRecord, SitePerson } from "../src/cms/types.ts";
import {
  attachmentName,
  countByForm,
  formLabel,
  isDefinedForm,
  listedForms,
  recordCountLabel,
  replyHref
} from "../src/components/forms/submissions.ts";
import { countPeople, deletePeopleCopy, emailAction, refreshPeopleExport, toPersonRecord, viewPeople } from "../src/components/people/people.ts";
import { createMockPeople, seedPeople } from "../src/cms/mock-people.ts";
import { cloneSeedCollections } from "@three-acts/authoring/cms/seed";

const submissions = collectionRegistry.find(({ id }) => id === "form-submissions") as unknown as CmsCollectionSummary;

function submission(id: string, form: string): CmsRecord {
  return { id, values: { form }, publishStatus: "published", createdAt: "2026-08-01T10:00:00Z", modifiedAt: "2026-08-01T10:00:00Z" };
}

describe("form submissions", () => {
  it("names the open form, counts each form and says what the footer is counting", () => {
    assert.equal(formLabel(submissions, "contact"), "Contact");
    assert.deepEqual([...countByForm([submission("a", "contact"), submission("b", "contact"), submission("c", "newsletter")])], [["contact", 2], ["newsletter", 1]]);
    assert.equal(recordCountLabel(submissions, 1, 1), "1 submission");
    assert.equal(recordCountLabel(submissions, 12, 48), "12 of 48 submissions");
    assert.equal(recordCountLabel({ ...submissions, id: "discount-codes", label: "Discount codes" }, 10, 10), "10 discount codes");
  });

  it("shows attachments by the name the sender gave them and replies by email", () => {
    assert.equal(attachmentName("https://files.example/form-004-studio%20portfolio.pdf?sig=1"), "studio portfolio.pdf");
    assert.equal(attachmentName("brief.docx"), "brief.docx");
    assert.equal(replyHref("ada+site@example.com", "Contact"), "mailto:ada%2Bsite@example.com?subject=Re%3A%20your%20contact%20form%20message");
  });

  it("lists the website's own forms first, then the others by name, and knows which were made in Source", () => {
    const made = { ...submissions, fields: submissions.fields.map((field) => field.key === "form"
      ? { ...field, options: [...(field.options ?? []), { label: "Trade account", value: "custom-trade" }, { label: "Other forms", value: "custom-other-forms" }] } : field) };
    const counts = new Map([["custom-job-application", 2], ["contact", 1]]);
    assert.deepEqual(listedForms(made, counts).map(({ label }) => label), ["Contact", "Newsletter", "Inquiry", "Job application", "Trade account"]);
    assert.deepEqual(["custom-trade", "custom-job-application", "contact", "custom-other-forms"].map((id) => isDefinedForm(made, id)), [true, false, false, false]);
  });
});

function person(overrides: Partial<SitePerson>): SitePerson {
  return {
    id: "per_1",
    name: "Ada Lovelace",
    email: "ada@example.com",
    status: "active",
    signInMethod: "password",
    emailVerified: true,
    lastSignedInAt: "2026-08-02T10:00:00Z",
    source: "signed_up",
    createdAt: "2026-01-01T10:00:00Z",
    ...overrides
  };
}

describe("people", () => {
  const list = [
    person({ id: "a", name: "Zoë Botha", lastSignedInAt: "2026-08-01T10:00:00Z" }),
    person({ id: "b", name: "ada mokoena", email: "ada@studio.example", lastSignedInAt: "2026-08-03T10:00:00Z" }),
    person({ id: "c", name: "Ben Ito", status: "invited", signInMethod: null, lastSignedInAt: null, createdAt: "2026-08-05T10:00:00Z" }),
    person({ id: "d", name: "Cara Lee", status: "disabled", signInMethod: "google" })
  ];

  it("filters by status, searches name and email, and sorts the never-signed-in last", () => {
    assert.deepEqual(viewPeople(list, { filter: "all", query: "", sort: "signed-in-desc" }).map(({ id }) => id), ["b", "d", "a", "c"]);
    assert.deepEqual(viewPeople(list, { filter: "all", query: "", sort: "name-asc" }).map(({ id }) => id), ["b", "c", "d", "a"]);
    assert.deepEqual(viewPeople(list, { filter: "active", query: "STUDIO", sort: "name-asc" }).map(({ id }) => id), ["b"]);
    assert.deepEqual(countPeople(list), { all: 4, active: 2, invited: 1, disabled: 1 });
    assert.deepEqual(list.map(({ id }) => id), ["a", "b", "c", "d"], "the input stays as it was");
  });

  it("offers the email that fits the account, and never a reset for Google sign-in", () => {
    assert.equal(emailAction(list[0]), "password-reset");
    assert.equal(emailAction(list[2]), "invite");
    assert.equal(emailAction(list[3]), null);
    assert.equal(emailAction(person({ signInMethod: "magic_link" })), null);
  });

  it("shows people in the table by the design's columns", () => {
    const row = toPersonRecord(list[2]);
    assert.equal(row.values.status, "Invited");
    assert.equal(row.values.signIn, "—");
    assert.equal(row.values.lastSignedIn, "Never");
    assert.equal(deletePeopleCopy([list[0]]).confirmLabel, "Delete account");
    assert.equal(deletePeopleCopy(list).title, "Delete 4 logins?");
    assert.match(deletePeopleCopy([list[0]]).description, /customer profile, form submissions and orders stay on file/);
    assert.match(deletePeopleCopy(list).description, /Customer profiles, form submissions and orders stay on file/);
  });

  it("checks authority for every export and refuses to widen a selection or fall back to stale data", async () => {
    const view = { filter: "active", query: "", sort: "name-asc" } as const;
    const requested = ["a"];
    const fresh = { ...list[0], name: "Updated name" };
    let calls = 0;
    const adapter = {
      async listPeople() {
        if (++calls === 1) return [list[1], fresh];
        if (calls === 2) return [list[1], { ...fresh, status: "disabled" as const }];
        throw Object.assign(new Error("Access revoked"), { code: "forbidden" });
      }
    };
    assert.deepEqual((await refreshPeopleExport(adapter, requested, view)).records, [fresh]);
    assert.equal((await refreshPeopleExport(adapter, requested, view)).records, null);
    await assert.rejects(refreshPeopleExport(adapter, requested, view), { code: "forbidden" });
    assert.equal(calls, 3);
  });

  it("seeds the mock's people from the shop's customers", () => {
    const customers = cloneSeedCollections().customers;
    const seeded = seedPeople(customers);
    assert.equal(seeded.length, customers.length);
    assert.deepEqual(countPeople(seeded), { all: 150, active: 128, invited: 17, disabled: 5 });
    assert.equal(new Set(seeded.map(({ id }) => id)).size, seeded.length);
    for (const entry of seeded) {
      assert.match(entry.id, /^per_[0-9a-z]{6}$/);
      assert.ok(customers.some(({ id }) => id === entry.customerId));
      if (entry.status === "invited") assert.equal(entry.lastSignedInAt, null);
    }
  });

  it("tracks access changes for one mock account without reviving its history after removal", async (t) => {
    Object.defineProperty(globalThis, "window", { configurable: true, value: { setTimeout: (cb: () => void) => cb() } });
    t.after(() => Reflect.deleteProperty(globalThis, "window"));
    const adapter = createMockPeople(cloneSeedCollections());
    const [a, b] = await adapter.listPeople();
    const changes = (id: string) => adapter.getPerson(id).then((account: SitePerson) => account.accessHistory);
    await adapter.personAction(a.id, "disable");
    await adapter.personAction(a.id, "enable");
    assert.deepEqual((await changes(a.id))?.map(({ disabled }) => disabled), [false, true]);
    assert.deepEqual(await changes(b.id), []);
    assert.equal("accessHistory" in (await adapter.listPeople())[0], false);
    await adapter.deletePerson(a.id);
    await assert.rejects(changes(a.id), { code: "not_found" });
  });
});
