import assert from "node:assert/strict";
import { test } from "node:test";
import type { MembersView } from "@three-acts/authoring/agency";
import { addressReach, applyAddresses, applyForm, canRoute, emptyForm, formDraft, formRows, withoutForm, withTyped } from "../src/components/site-content/form-draft.ts";
import { definitionsProblem, recipientsProblem, type SiteFormSettings } from "../src/cms/site-forms.ts";

const settings: SiteFormSettings = {
  version: 3,
  definitions: [{ id: "custom-quote", label: "Quote", enabled: false, fields: [{ key: "size", label: "Size", type: "select", required: true, options: [{ value: "big", label: "Big" }] }] }],
  recipients: { default: ["a@b.co", "c@b.co"], forms: { contact: [], "custom-quote": ["d@b.co"] } },
  seen: [{ id: "custom-job-application", count: 4, lastAt: "" }, { id: "contact", count: 2, lastAt: "" }]
};
const row = (id: string) => formRows(settings).find((entry) => entry.id === id)!;

test("every form is listed once, with its count and how it's set up", () => {
  assert.deepEqual(formRows(settings), [
    { id: "custom-quote", label: "Quote", state: "off", count: 0 },
    { id: "contact", label: "Contact", state: "built-in", count: 2 },
    { id: "newsletter", label: "Newsletter", state: "built-in", count: 0 },
    { id: "inquiry", label: "Inquiry", state: "built-in", count: 0 },
    { id: "custom-job-application", label: "Job application", state: "undefined", count: 4 }
  ]);
});

test("an untouched form saves back as it was", () => {
  const saved = applyForm(formDraft(row("custom-quote"), settings), settings);
  assert.deepEqual(saved.definitions, settings.definitions);
  assert.deepEqual(saved.problems, {});
});

test("a form without a definition only changes who gets an email", () => {
  const job = formDraft(row("custom-job-application"), settings);
  assert.equal(job.defined, false);
  const saved = applyForm({ ...job, routing: "none" }, settings);
  assert.equal(saved.definitions, undefined);
  assert.deepEqual(saved.recipients?.forms["custom-job-application"], []);
  const contact = applyForm({ ...formDraft(row("contact"), settings), routing: "default" }, settings);
  assert.deepEqual(Object.keys(contact.recipients!.forms), ["custom-quote"], "back to the usual addresses");
  assert.equal(canRoute("custom-other-forms"), false);
});

test("a new form never takes the ID of one the site already sends", () => {
  const { definitions, id, problems } = applyForm({ ...emptyForm(), label: "Job application", routing: "own", fields: [
    { uid: "1", key: "", label: "Email", type: "email" }, { uid: "2", key: "", label: "", type: "text" }
  ] }, settings);
  assert.equal(id, "custom-job-application-2");
  assert.equal(definitions?.at(-1)?.fields[0].key, "email2", "email is one of the form's own fields");
  assert.deepEqual(Object.keys(problems).sort(), ["2", "addresses"]);
});

test("what's saved passes the API's checks", () => {
  const { definitions, recipients } = applyForm({ ...emptyForm(), label: "Visit", fields: [{ uid: "1", key: "", label: "Day", type: "select", options: [{ label: "Mon", value: "" }] }] }, settings);
  assert.equal(definitionsProblem(definitions!), undefined);
  assert.equal(recipients, undefined);
  const removed = withoutForm("custom-quote", settings);
  assert.deepEqual([removed.definitions, removed.recipients?.forms], [[], { contact: [] }]);
  assert.equal(recipientsProblem(removed.recipients!), undefined);
});

test("addresses are only sent when they change, so a developer's own setting survives other edits", () => {
  const outside: SiteFormSettings = { ...settings, recipients: { default: [], forms: {} }, environmentInbox: true };
  const quote = formDraft(row("custom-quote"), outside);
  const sends = (saved: object) => "recipients" in saved;
  assert.equal(sends(applyForm({ ...quote, label: "Get a quote", enabled: true }, outside)), false, "renaming a form");
  assert.equal(sends(applyForm({ ...emptyForm(), label: "Visit" }, outside)), false, "adding a form");
  assert.equal(sends(withoutForm("custom-quote", outside)), false, "removing a form without its own addresses");
  assert.equal(applyAddresses([], outside), undefined);
  assert.deepEqual(applyAddresses(["new@b.co"], outside), { recipients: { default: ["new@b.co"], forms: {} } });

  const own = formDraft(row("custom-quote"), settings);
  assert.equal(sends(applyForm({ ...own, label: "Get a quote" }, settings)), false);
  assert.deepEqual(applyForm({ ...own, addresses: ["e@b.co"] }, settings).recipients?.forms, { contact: [], "custom-quote": ["e@b.co"] });
  assert.equal(applyAddresses(["a@b.co", "c@b.co"], settings), undefined);
  assert.equal(sends(withoutForm("custom-quote", settings)), true);
});

test("only people who can read submissions get the answers", () => {
  const member = (email: string, role: string, access?: unknown) => ({ id: email, name: email, email, role, agency: false, isYou: false, ...(access ? { access } : {}) });
  const members = {
    agencyAdmins: [{ id: "o", name: "Owner", email: "Owner@studio.co" }],
    members: [member("admin@b.co", "admin"), member("editor@b.co", "editor"), member("here@b.co", "admin", { projects: [], sites: ["shop"] }),
      member("elsewhere@b.co", "admin", { projects: [], sites: ["blog"] }), member("project@b.co", "admin", { projects: ["p1"], sites: [] })]
  } as unknown as MembersView;
  const reach = (email: string) => addressReach(email, members, "shop");
  assert.deepEqual(["owner@studio.co", "admin@b.co", "here@b.co"].map(reach), ["full", "full", "full"]);
  assert.deepEqual(["editor@b.co", "elsewhere@b.co", "stranger@b.co"].map(reach), ["notice", "notice", "notice"]);
  assert.equal(reach("project@b.co"), undefined, "a project's sites aren't known here");
  assert.equal(addressReach("admin@b.co", undefined, "shop"), undefined);
});

test("an address that was typed but not added is saved too, or says what's wrong", () => {
  assert.deepEqual(withTyped(["a@b.co"], " "), { addresses: ["a@b.co"] });
  assert.deepEqual(withTyped(["a@b.co"], " c@b.co "), { addresses: ["a@b.co", "c@b.co"] });
  assert.ok(withTyped(["a@b.co"], "c@b").problem);
  const own = { ...emptyForm(), label: "Visit", routing: "own" as const };
  assert.deepEqual(applyForm({ ...own, typed: "c@b.co" }, settings).recipients?.forms["custom-visit"], ["c@b.co"]);
  assert.ok(applyForm({ ...own, typed: "c@b" }, settings).problems.addresses);
});
