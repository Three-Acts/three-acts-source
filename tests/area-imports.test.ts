import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { collectionRegistry, type CmsCollection } from "@three-acts/authoring/cms";
import { parseCsv } from "../src/lib/csv.ts";
import { autoMapColumns, previewImport } from "../src/lib/import-preview.ts";
import {
  pageSettingsImport,
  peopleImport,
  peopleImportCollection,
  imageFileName,
  planCategories,
  productImport,
  productRows,
  storeCurrency,
  redirectImport,
  submissionImport,
  submissionRows
} from "../src/components/import/area-imports.ts";

// The mock adapter models browser latency through window.setTimeout and reads its failure switches from sessionStorage.
Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: { setTimeout: globalThis.setTimeout.bind(globalThis), sessionStorage: { getItem: () => null } }
});
const { mockCmsBackend } = await import("../src/cms/mock-adapter.ts");
const { data, people } = mockCmsBackend;

const collection = (id: string) => collectionRegistry.find((item) => item.id === id) as CmsCollection;
/** The collection as an area's import shows it: only its fields, by its names. */
const scoped = (id: string, keys: readonly string[], copy: Record<string, { label?: string }> = {}): CmsCollection => {
  const source = collection(id);
  return { ...source, fields: keys.map((key) => ({ ...source.fields.find((field) => field.key === key)!, ...(copy[key]?.label ? { label: copy[key].label } : {}) })) };
};

describe("area import copy", () => {
  it("words each area's toast from what was imported and skipped", () => {
    assert.deepEqual(redirectImport.notice(58, 3), {
      title: "Imported 58 redirects",
      description: "3 were skipped because their From path already redirects. Rebuild the website to apply imported rules."
    });
    assert.deepEqual(redirectImport.notice(1, 0), { title: "Imported 1 redirect", description: "Rebuild the website to apply imported rules." });
    assert.equal(redirectImport.notice(0, 1).description, "1 was skipped because its From path already redirects.");
    assert.deepEqual(productImport("ZAR").notice(24, 2), { title: "Imported 24 products", description: "They’re drafts until published. 2 new categories were created." });
    assert.deepEqual(productImport("ZAR").notice(1, 0), { title: "Imported 1 product", description: "It’s a draft until published." });
    assert.deepEqual(submissionImport("Contact", "contact").notice(Array.from({ length: 86 }, () => ({ form: "contact" }))), { title: "Imported 86 submissions into Contact", description: "They keep their original dates. No notification emails were sent." });
    assert.deepEqual(submissionImport("Contact", "contact").notice([{ form: "contact" }, { form: "newsletter" }]), { title: "Imported 2 submissions", description: "1 went to the form named in the file. They keep their original dates. No notification emails were sent." });
    assert.deepEqual(pageSettingsImport.notice(12, 2), { title: "Updated 12 pages", description: "2 rows were skipped because their URLs aren’t pages on the site." });
    assert.deepEqual(peopleImport.notice(40, 0), { title: "Imported 40 people", description: "They’re Invited until they claim their account. No emails were sent yet." });
    assert.match(peopleImport.notice(3, 2).description, /2 were skipped because those emails are already on the site\.$/);
  });

  it("offers no password field for people, and no page name for pages", () => {
    assert.deepEqual(peopleImportCollection.fields.map((field) => field.key), ["name", "email", "phone", "joinedAt"]);
    assert.equal(pageSettingsImport.fieldKeys.includes("pageName"), false);
    assert.equal(pageSettingsImport.fieldKeys[0], "pagePath");
  });
});

describe("area import previews", () => {
  it("maps a redirect CSV by its usual headers and reads paths and codes the way redirects store them", () => {
    const target = scoped("redirect-rules", redirectImport.fieldKeys, redirectImport.fieldCopy);
    const table = parseCsv("Old URL,New URL,Type\nhttps://old.example/documentation,/docs,Temporary\n/partners,/agencies,308");
    const mapping = autoMapColumns(table.headers, target);
    assert.deepEqual([mapping.sourcePath, mapping.targetUrl, mapping.statusCode], ["0", "1", "2"]);
    const preview = previewImport(table, target, mapping, [], undefined, { transforms: redirectImport.transforms });
    assert.deepEqual(preview.issues, []);
    assert.deepEqual(preview.rows.map((row) => [row.sourcePath, row.statusCode]), [["documentation", "302"], ["partners", "308"]]);
  });

  it("matches product categories by name and keeps unknown ones to create", () => {
    const target = collection("products");
    const categories = new Map([["licenses", "Licenses"]]);
    const table = parseCsv("Title,Category\nBundle,licenses\nTeam,LICENSES\nMugs,Merch");
    const mapping = { title: "0", category: "1" };
    const preview = previewImport(table, target, mapping, [], new Map([["category", categories]]), { createReferences: productImport("ZAR").createReferences });
    assert.equal(preview.issues.some((issue) => issue.field === "Category"), false, "a missing category isn't a problem");
    assert.deepEqual(preview.rows.map((row) => row.category), ["licenses", "licenses", "Merch"]);

    const withoutCreate = previewImport(table, target, mapping, [], new Map([["category", categories]]));
    assert.ok(withoutCreate.issues.some((issue) => issue.field === "Category"), "the CMS default still flags it");
  });

  it("keeps a product's image link for the import to download, and reads it as a file name", () => {
    const target = collection("products");
    const table = parseCsv("Title,Image URL\nMug,https://cdn.example/products/mug%20front.jpg");
    const mapping = autoMapColumns(table.headers, scoped("products", productImport("ZAR").fieldKeys, productImport("ZAR").fieldCopy));
    assert.equal(mapping.images, "1");
    const kept = previewImport(table, target, mapping, [], undefined, { imageLinks: true });
    assert.equal(kept.rows[0].images, "https://cdn.example/products/mug%20front.jpg");
    assert.equal(productImport("ZAR").fieldCopy.images.display(String(kept.rows[0].images)), "mug front.jpg");
    // A plain gallery import should flag the bare URL before it can lose the image.
    const ordinary = previewImport(table, target, mapping);
    assert.equal(ordinary.issues.length, 1);
    assert.equal(ordinary.issues[0].field, "Images");
    assert.match(ordinary.issues[0].message, /in a list/);
    // Plain http isn't downloaded, so the preview says so before the import is run.
    const plain = previewImport(parseCsv("Title,Image URL\nMug,http://cdn.example/mug.jpg"), target, mapping, [], undefined, { imageLinks: true });
    assert.deepEqual(plain.issues.map((issue) => issue.message), ["Only https image links can be downloaded."]);
  });

  it("compares people's emails without case, flags future joined dates and knows who's already on the site", () => {
    const table = parseCsv("Name,Email,Joined\nAda,ADA@studio.example,2999-01-01\nBen,ben@studio.example,");
    const mapping = autoMapColumns(table.headers, peopleImportCollection);
    const preview = previewImport(table, peopleImportCollection, mapping, [], undefined, { transforms: peopleImport.transforms, checkRow: peopleImport.checkRow });
    assert.equal(preview.rows[0].email, "ada@studio.example");
    assert.deepEqual(preview.issues.map((issue) => [issue.row, issue.message]), [[2, "Joined can’t be in the future."]]);
    const existing = peopleImport.existingFrom([{ id: "per_1", name: "Ben", email: "Ben@Studio.example", status: "active", signInMethod: "email", emailVerified: null, lastSignedInAt: null, source: "signup", createdAt: "2026-01-01T00:00:00.000Z" }]);
    assert.equal(existing[0].values.email, "ben@studio.example");
  });

  it("flags a person's email that isn't an address, and repeats within the file", () => {
    const table = parseCsv("Full name,Email,Joined\nAda,ada@studio.example,2024-05-01\nBen,ben at studio,\nAda again,ada@studio.example,");
    const mapping = autoMapColumns(table.headers, peopleImportCollection);
    assert.equal(mapping.joinedAt, "2");
    const preview = previewImport(table, peopleImportCollection, mapping, [], undefined, { checkRow: peopleImport.checkRow });
    assert.ok(preview.issues.some((issue) => issue.row === 3 && issue.field === "Email" && /isn’t an email address/.test(issue.message)));
    assert.ok(preview.issues.some((issue) => issue.row === 4 && issue.field === "Email"));
  });
});

describe("area import data", () => {
  it("plans one new category per unknown name, with a free slug, and points products at it", () => {
    const plan = planCategories(
      [{ title: "A", category: "Single Origin" }, { title: "B", category: "single origin" }, { title: "C", category: "Licenses" }, { title: "D", category: "licenses" }, { title: "E", category: "" }],
      [{ values: { name: "Licenses", slug: "licenses" } }, { values: { name: "Old", slug: "single-origin" } }]
    );
    assert.deepEqual(plan.create, [{ name: "Single Origin", slug: "single-origin-2" }]);
    assert.deepEqual(plan.rows.map((row) => row.category), ["single-origin-2", "single-origin-2", "licenses", "licenses", ""]);
  });

  it("prices products in the store's currency and slugs them from their names", () => {
    assert.equal(storeCurrency([{ values: { currency: "USD" } }, { values: { currency: "ZAR" } }, { values: { currency: "ZAR" } }]), "ZAR");
    assert.equal(storeCurrency([]), "ZAR");
    assert.deepEqual(productRows([{ title: "Ethiopia Yirgacheffe 250 g" }, { title: "Ethiopia Yirgacheffe 250 g" }, { title: "" }], "ZAR", ["ethiopia-yirgacheffe-250-g"]), [
      { title: "Ethiopia Yirgacheffe 250 g", currency: "ZAR", slug: "ethiopia-yirgacheffe-250-g-2" },
      { title: "Ethiopia Yirgacheffe 250 g", currency: "ZAR", slug: "ethiopia-yirgacheffe-250-g-3" },
      { title: "", currency: "ZAR", slug: "product" }
    ]);
    const setup = productImport("ZAR");
    assert.equal(setup.fieldCopy.price.help, "In ZAR, with up to two decimal places.");
    assert.match(setup.fieldCopy.inventory.help, /Blank stock imports as 0.*Enter available units/);
    assert.equal(setup.fieldCopy.images.display("https://cdn.example/products/eth%201.jpg?w=800"), "eth 1.jpg");
    assert.equal(imageFileName("not a url"), "not a url");
  });

  it("puts imported submissions in the open form unless they name another, and dates the undated ones now", () => {
    const now = new Date("2026-12-09T10:00:00.000Z");
    assert.deepEqual(submissionRows([{ message: "Hi", submittedAt: "2026-03-02T09:30:00.000Z" }, { message: "Hey", form: "newsletter" }], "contact", now), [
      { message: "Hi", form: "contact", submittedAt: "2026-03-02T09:30:00.000Z" },
      { message: "Hey", form: "newsletter", submittedAt: "2026-12-09T10:00:00.000Z" }
    ]);
  });
});

describe("mock imports", () => {
  it("keeps page paths immutable and rejects invented settings when no website is connected", async () => {
    const { records } = await data.listRecords("page-settings");
    const page = records[0];
    const values = { ...page.values, pagePath: "/not-in-this-build" };
    await assert.rejects(data.createRecord("page-settings", values), { code: "unavailable" });
    await assert.rejects(data.importRecords("page-settings", [values]), { code: "validation" });
    await assert.rejects(data.saveRecord("page-settings", { ...page, values }), { code: "validation" });
  });

  it("updates pages by URL as drafts and counts the rows that match none", async () => {
    const { records } = await data.listRecords("page-settings");
    const about = records.find((record) => record.values.pagePath === "/about")!;
    const result = await data.importUpdates("page-settings", "pagePath", [{ pagePath: "https://old.example/about/", metaTitle: "About the studio" }, { pagePath: "/nope" }]);
    assert.equal(result.unmatched, 1);
    assert.equal(result.records[0].id, about.id);
    const saved = await data.getRecord("page-settings", about.id);
    assert.equal(saved.values.metaTitle, "About the studio");
    assert.equal(saved.values.pagePath, "/about");
    assert.equal(saved.publishStatus, "draft");
  });

  it("keeps Assets unchanged when a linked product image fails validation", async () => {
    const before = (await data.listRecords("media-library")).total;
    await assert.rejects(data.importRecords("products", [
      { title: "First", sku: "MOCK-IMG-1", images: "https://cdn.example/first.jpg" },
      { title: "Second", sku: "MOCK-IMG-2", images: "http://cdn.example/second.jpg" }
    ], { downloadImages: true }), /Only https image links/);
    assert.equal((await data.listRecords("media-library")).total, before);
  });

  it("adds a product's linked image to Assets", async () => {
    const before = (await data.listRecords("media-library")).total;
    const [product] = await data.importRecords("products", [{ title: "Mug", sku: "MOCK-MUG-1", images: "https://cdn.example/mug.jpg" }], { downloadImages: true });
    assert.equal(product.values.images, JSON.stringify([{ src: "https://cdn.example/mug.jpg", fileName: "mug.jpg" }]));
    const after = await data.listRecords("media-library");
    assert.equal(after.total, before + 1);
    assert.equal(after.records[0].values.assetName, "mug.jpg");
  });

  it("skips redirects whose From path exists, and restores submissions with an id", async () => {
    const imported = await data.importRecords("redirect-rules", [{ sourcePath: "documentation", targetUrl: "/x" }, { sourcePath: "mock-new-path", targetUrl: "/y" }], { onExisting: "skip" });
    assert.deepEqual(imported.map((record) => record.values.sourcePath), ["mock-new-path"]);
    const [submission] = await data.importRecords("form-submissions", [{ submittedBy: "Ada", email: "ada@studio.example", message: "Hi", form: "contact", submittedAt: "2026-03-02T09:30:00.000Z" }]);
    assert.equal(submission.values.submittedAt, "2026-03-02T09:30:00.000Z");
    assert.equal(submission.values.submissionId, `sub_${submission.id}`);
    assert.equal(submission.createdAt, "2026-03-02T09:30:00.000Z");
  });

  it("adds people as Invited, skips emails already there and sends their invites", async () => {
    const [existing] = await people!.listPeople();
    const result = await people!.importPeople([
      { name: "Sam Dube", email: "sam.dube@studio.example", joinedAt: "2024-05-01T08:00:00.000Z" },
      { name: "Again", email: existing.email.toUpperCase() }
    ]);
    assert.equal(result.skipped, 1);
    assert.equal(result.people[0].status, "invited");
    assert.equal(result.people[0].createdAt, "2024-05-01T08:00:00.000Z");
    assert.equal((await people!.listPeople())[0].email, "sam.dube@studio.example");
    await assert.rejects(people!.importPeople([{ name: "Bad", email: "nope" }]), /Import row 1: “nope” isn’t an email address\./);
    assert.deepEqual(await people!.invitePeople([result.people[0].id, existing.id]), { sent: existing.status === "invited" ? 2 : 1, delivery: "email" });
  });
});
