import { imageSrc, importedPastDate, isEmailAddress, normalizePagePath, redirectSourcePath, redirectStatusCode, slugify } from "@three-acts/authoring/cms";
import { isCustomFormId } from "@three-acts/sdk/forms";
import type { CmsCollectionSummary, CmsRecord, CmsRecordValue, SitePerson } from "../../cms/types";
import { formatDateTime } from "../../lib/format";
import { formatCellMoney } from "../../lib/table-values";
import type { ImportFieldCopy, ImportFixedField } from "./import-screen";
import { plural } from "../../lib/plural";

/**
 * What each site area's CSV import says and offers, beyond the CMS default:
 * the copy from the Figma Import sections and the fields a column can feed.
 * The screen and its steps are the shared ImportScreen.
 */

export const redirectImport = {
  title: "Import redirects",
  intro: "Moving from another site? Choose a CSV of old and new paths, map its columns and review each redirect before importing. Rows whose From path already has a redirect are skipped.",
  noun: { one: "redirect", many: "redirects" },
  fieldKeys: ["sourcePath", "targetUrl", "statusCode"],
  fieldCopy: {
    // Stored without the leading slash, shown with it.
    sourcePath: { label: "From", type: "Path", help: "", display: (value: string) => `/${value}` },
    targetUrl: { label: "To", type: "Path or URL" },
    statusCode: { label: "Type", type: "Choice", help: "301 is permanent and keeps search ranking; 302 is temporary.", display: redirectTypeLabel }
  } satisfies Record<string, ImportFieldCopy>,
  // Existing From paths are skipped by the server, so they aren't problems here.
  checkExisting: false,
  transforms: { sourcePath: redirectSourcePath, statusCode: redirectStatusCode },
  notice: (imported: number, skipped: number) => ({
    title: `Imported ${plural(imported, "redirect", "redirects")}`,
    description: skipped
      ? `${skipped} ${skipped === 1 ? "was" : "were"} skipped because ${skipped === 1 ? "its" : "their"} From path already redirects.${imported ? " Rebuild the website to apply imported rules." : ""}`
      : "Rebuild the website to apply imported rules."
  })
};

/** "Permanent (301)": a redirect code as the import names it. */
export function redirectTypeLabel(code: string): string {
  return code === "302" || code === "307" ? `Temporary (${code})` : code === "301" || code === "308" ? `Permanent (${code})` : code;
}

/** The file name in an image link, as the preview shows it ("eth.jpg"). */
export function imageFileName(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).pop() ?? "") || url;
  } catch {
    return url;
  }
}

/** Products are priced in the store's currency, which the file doesn't carry. */
export function productImport(currency: string) {
  return {
    intro: "Choose a CSV of products, map its columns to product fields and review each row before importing. New products start as drafts and existing products are never changed. Categories are matched by name; ones that don’t exist yet are created.",
    noun: { one: "product", many: "products" },
    fieldKeys: ["title", "sku", "price", "inventory", "category", "images", "description"],
    fieldCopy: {
      title: { label: "Name" },
      sku: { help: "" },
      price: { type: "Money", help: `In ${currency}, with up to two decimal places.`, display: (value: string) => formatCellMoney(value, currency) },
      inventory: { label: "Stock", help: "Blank stock imports as 0. Enter available units before selling or choose Pre-order in the draft." },
      category: { help: "Matched by name. Categories that don’t exist yet are created." },
      images: { label: "Image", type: "Image", help: "Downloaded into Assets when the import runs.", display: imageFileName },
      description: { type: "Long text", help: "Shown on the product page." }
    } satisfies Record<string, ImportFieldCopy>,
    createReferences: ["category"],
    imageLinks: true,
    notice: (imported: number, createdCategories: number) => ({
      title: `Imported ${plural(imported, "product", "products")}`,
      description: `${imported === 1 ? "It’s a draft" : "They’re drafts"} until published.${createdCategories ? ` ${createdCategories === 1 ? "1 new category was" : `${createdCategories} new categories were`} created.` : ""}`
    })
  };
}

/**
 * What a product import adds to each row: the store's currency and a URL slug
 * from its name (the file's own handle isn't imported), unique among the
 * products already there and the rest of the file.
 */
export function productRows(
  rows: ReadonlyArray<Record<string, CmsRecordValue>>,
  currency: string,
  existingSlugs: Iterable<string>
): Array<Record<string, CmsRecordValue>> {
  const taken = new Set(existingSlugs);
  return rows.map((row) => {
    const base = slugify(typeof row.title === "string" ? row.title : "") || "product";
    let slug = base;
    for (let suffix = 2; taken.has(slug); suffix += 1) slug = `${base}-${suffix}`;
    taken.add(slug);
    return { ...row, currency, slug };
  });
}

/** The currency most of the store's products use; ZAR for an empty store. */
export function storeCurrency(products: ReadonlyArray<{ values: Record<string, CmsRecordValue> }>): string {
  const counts = new Map<string, number>();
  for (const product of products) {
    const code = typeof product.values.currency === "string" ? product.values.currency : "";
    if (code) counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  return [...counts].sort((left, right) => right[1] - left[1])[0]?.[0] ?? "ZAR";
}

/** Submissions go into the open form, unless the file says which form they came from. */
export function submissionImport(formName: string, formId: string) {
  return {
    title: `Import into ${formName}`,
    intro: "Restore submissions from a backup. Choose a CSV exported from this form or another tool, map its columns to the form’s fields and review them before importing. Imported submissions keep their original dates.",
    noun: { one: "submission", many: "submissions" },
    fieldKeys: [
      "submittedBy", "email", "form",
      "message", "company", "submittedAt", "phone",
      "consent", "replyConsent", "marketingConsent", "formRevision", "score", "attachment", "customFields"
    ],
    fieldCopy: {
      submittedBy: { label: "Name" },
      email: { type: "Email" },
      form: { help: `Empty means ${formName}.`, optional: true },
      message: { type: "Long text", help: "What the visitor wrote." },
      company: { help: "Optional on the form." },
      phone: { help: "Optional on the form." },
      consent: { label: "Legacy consent", help: "Empty means consent was not recorded." },
      customFields: { type: "Answer snapshot", help: "Use the Configured answers column from the original export." },
      submittedAt: { label: "Received", type: "Date", help: "Kept as the original date. Empty uses the time of the import.", display: (value: string) => formatDateTime(value) }
    } satisfies Record<string, ImportFieldCopy>,
    checkRow: (row: Record<string, CmsRecordValue>) => {
      if (row.customFields && !isCustomFormId(row.form || formId)) {
        return [{ field: "Configured answers", message: "Keep the Form column from the original export, so these answers stay with their form." }];
      }
      return [];
    },
    notice: (rows: ReadonlyArray<Record<string, CmsRecordValue>>) => {
      const elsewhere = rows.filter(({ form }) => form !== formId).length;
      return {
        title: `Imported ${plural(rows.length, "submission", "submissions")}${elsewhere ? "" : ` into ${formName}`}`,
        description: `${elsewhere ? `${elsewhere === rows.length ? "They" : elsewhere} went to the form named in the file. ` : ""}They keep their original dates. No notification emails were sent.`
      };
    }
  };
}

/** Every imported submission has a form, the open one unless the file names another, and a received date. */
export function submissionRows(rows: ReadonlyArray<Record<string, CmsRecordValue>>, form: string, now = new Date()): Array<Record<string, CmsRecordValue>> {
  return rows.map((row) => ({ ...row, form: row.form || form, submittedAt: typeof row.submittedAt === "string" && row.submittedAt ? row.submittedAt : now.toISOString() }));
}

export const pageSettingsImport = {
  title: "Import page settings",
  intro: "Bring search and sharing settings over from another site. Choose a CSV, map its columns and review each page before updating. Rows match pages by URL; pages themselves come from the site’s code, so rows for URLs that aren’t pages are skipped.",
  noun: { one: "page", many: "pages" },
  verb: "Update" as const,
  // Search and sharing basics; the page name is the CMS's own label, so it isn't imported.
  fieldKeys: ["pagePath", "metaTitle", "metaDescription", "ogTitle", "ogImage"],
  fieldCopy: {
    pagePath: { label: "URL", help: "" },
    metaTitle: { help: "" },
    metaDescription: { help: "Shown under the title in search results. Aim for 150–160 characters." },
    ogTitle: { label: "Open Graph title", help: "Leave empty to use the meta title." },
    ogImage: { label: "Open Graph image", help: "Shown when the page is shared. 1200 × 630 px works best.", display: (value: string) => imageSrc(value) || value }
  } satisfies Record<string, ImportFieldCopy>,
  match: { field: "pagePath", normalize: normalizePagePath },
  notice: (updated: number, unmatched: number) => ({
    title: `Updated ${plural(updated, "page", "pages")}`,
    description: unmatched
      ? `${plural(unmatched, "row was", "rows were")} skipped because ${unmatched === 1 ? "its URL isn’t a page" : "their URLs aren’t pages"} on the site.`
      : "The changes are drafts until published."
  })
};

/**
 * People aren't a collection, so their import describes the fields itself.
 * No password field exists: people set their own when they claim the account.
 */
export const peopleImportCollection: CmsCollectionSummary = {
  id: "people",
  label: "People",
  tableName: "people",
  mode: "data",
  titleField: "name",
  fields: [
    { key: "name", label: "Name", type: "text", required: true },
    { key: "email", label: "Email", type: "text", required: true, unique: true },
    { key: "phone", label: "Phone", type: "text", helpText: "Optional." },
    { key: "joinedAt", label: "Joined", type: "datetime", helpText: "Kept from the old system. Empty uses the import date." }
  ],
  listColumns: []
} as unknown as CmsCollectionSummary;

export const peopleImport = {
  title: "Import people",
  intro: "Bring people over from another system before launch. Choose a CSV, map its columns and review each person before importing. They’re added as Invited and set their own password from an invite email. Passwords are never imported.",
  noun: { one: "person", many: "people" },
  fieldCopy: {
    email: { type: "Email" },
    phone: { type: "Phone" },
    joinedAt: { type: "Date", display: (value: string) => formatDateTime(value, { dateOnly: true }) }
  } satisfies Record<string, ImportFieldCopy>,
  fixedFields: [{ label: "Status", type: "Set by the import", help: "Imported people stay Invited until they claim their account.", value: "Invited" }] satisfies ImportFixedField[],
  // Emails are compared without case, as the API does, so a repeat or an existing person shows before importing.
  transforms: { email: (value: string) => value.trim().toLowerCase() },
  // The people already on the site: their rows are left out of the count and skipped by the import.
  checkExisting: false,
  existingFrom: (people: readonly SitePerson[]): CmsRecord[] => people.map((person) => ({
    id: person.id,
    publishStatus: "not_published",
    createdAt: person.createdAt,
    modifiedAt: person.createdAt,
    values: { name: person.name, email: person.email.toLowerCase() }
  })),
  checkRow: (row: Record<string, CmsRecordValue>) => {
    const problems: Array<{ field: string; message: string }> = [];
    const email = typeof row.email === "string" ? row.email.trim() : "";
    if (email && !isEmailAddress(email)) problems.push({ field: "Email", message: `“${email}” isn’t an email address.` });
    const joined = importedPastDate(row.joinedAt);
    if (joined && "problem" in joined) problems.push({ field: "Joined", message: `Joined ${joined.problem}.` });
    return problems;
  },
  notice: (imported: number, skipped: number) => ({
    title: `Imported ${plural(imported, "person", "people")}`,
    description: `They’re Invited until they claim their account. No emails were sent yet.${skipped ? ` ${plural(skipped, "was", "were")} skipped because ${skipped === 1 ? "that email is" : "those emails are"} already on the site.` : ""}`
  })
};

/**
 * Products name their category; the import matches it to a category by slug
 * or name (ignoring case) and plans a new category for each name that matches
 * none, so the products can point at it by slug.
 */
export function planCategories(
  rows: ReadonlyArray<Record<string, CmsRecordValue>>,
  categories: ReadonlyArray<{ values: Record<string, CmsRecordValue> }>,
  field = "category"
): { rows: Array<Record<string, CmsRecordValue>>; create: Array<{ name: string; slug: string }> } {
  const bySlug = new Set(categories.map((category) => String(category.values.slug ?? "")));
  const byName = new Map(categories.map((category) => [String(category.values.name ?? "").trim().toLowerCase(), String(category.values.slug ?? "")]));
  const create = new Map<string, { name: string; slug: string }>();
  const taken = new Set(bySlug);
  const resolved = rows.map((row) => {
    const value = typeof row[field] === "string" ? row[field].trim() : "";
    if (!value || bySlug.has(value)) return { ...row };
    const known = byName.get(value.toLowerCase()) ?? create.get(value.toLowerCase())?.slug;
    if (known) return { ...row, [field]: known };
    const base = slugify(value) || "category";
    let slug = base;
    for (let suffix = 2; taken.has(slug); suffix += 1) slug = `${base}-${suffix}`;
    taken.add(slug);
    create.set(value.toLowerCase(), { name: value, slug });
    return { ...row, [field]: slug };
  });
  return { rows: resolved, create: [...create.values()] };
}
