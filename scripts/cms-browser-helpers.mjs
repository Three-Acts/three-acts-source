// Shared steps for the CMS browser scripts. The suite runner hands these to
// every script on its env (`env.signIn`, `env.openSection`, `env.openCollection`,
// `env.toast`, `env.toastButton`),
// so a change to how the CMS signs in or lays out a site is fixed here once.
//
// The CMS opens on the agency's workspace dashboard. A site's editor lives at
// /workspaces/<workspace>/<site>, with its sections (CMS, Pages, Assets, Forms,
// Ecommerce, People, Settings) in the "Site" navigation.

/** Collections that live in the Ecommerce section rather than CMS, by their sidebar label. */
const ECOMMERCE_COLLECTIONS = new Set(["Orders", "Discounts", "Products", "Categories"]);
/** Ecommerce's shorter sidebar labels (site-areas.ts); the table keeps the collection's own label. */
const TABLE_LABELS = { Discounts: "Discount codes", Categories: "Product categories" };

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * @param {{ cms: string, mock: string }} env `cms` is the site's address in the CMS, e.g.
 *   http://localhost:5194/workspaces/default/main. `mock` is a second Source
 *   running on its sample data.
 */
export function cmsHelpers(env) {
  const siteNav = (page) => page.getByRole("navigation", { name: "Site", exact: true });

  /**
   * Opens the site, signs in if asked to, and waits for the site's editor.
   * Returns the session token and the headers for API calls made as that person.
   */
  async function signIn(page, { email = "suite@example.test", password = "audit-local" } = {}) {
    await page.goto(env.cms);
    const emailBox = page.getByRole("textbox", { name: "Email", exact: true });
    // A cold dev server takes a while to serve the first page.
    await Promise.race([emailBox.waitFor({ timeout: 60000 }), siteNav(page).waitFor({ timeout: 60000 })]).catch(() => undefined);
    if (await emailBox.isVisible()) {
      await emailBox.fill(email);
      await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
      await page.getByRole("button", { name: "Log in", exact: true }).click();
    }
    await siteNav(page).waitFor({ timeout: 60000 });
    const token = await page.evaluate(() => JSON.parse(localStorage.getItem("three-acts:cms-session:v1")).session.token);
    return { token, headers: { Authorization: `Bearer ${token}` } };
  }

  /**
   * The in-memory sample agency (`VITE_CMS_BACKEND` unset), for the dashboard
   * and builder workflows the single-site stack can't reach. Each browser
   * context starts from the sample again. Any password signs in.
   */
  async function signInMock(page, path = "/workspaces", email = "cameron@studio.example") {
    await page.goto(new URL(path, env.mock).toString());
    const emailBox = page.getByRole("textbox", { name: "Email", exact: true });
    await emailBox.waitFor({ timeout: 60000 });
    await emailBox.fill(email);
    await page.getByRole("textbox", { name: "Password", exact: true }).fill("audit-local");
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await emailBox.waitFor({ state: "detached", timeout: 60000 });
  }

  /** Opens one of the site's sections: "CMS", "Pages", "Assets", "Forms", "Ecommerce", "People" or "Settings". */
  async function openSection(page, name) {
    const button = siteNav(page).getByRole("button", { name, exact: true });
    if ((await button.getAttribute("aria-current")) !== "page") await button.click();
  }

  /** Opens a collection's records by its sidebar label (e.g. "Articles", "Products") and waits for its table. */
  async function openCollection(page, label) {
    const section = ECOMMERCE_COLLECTIONS.has(label) ? "Ecommerce" : "CMS";
    await openSection(page, section);
    const nav = page.getByRole("navigation", { name: `${section === "CMS" ? "Collections" : section}: collections`, exact: true });
    await nav.getByRole("button", { name: new RegExp(`^${escape(label)}\\s+\\d+$`) }).click();
    const tableLabel = section === "Ecommerce" ? (TABLE_LABELS[label] ?? label) : label;
    const grid = page.getByRole("grid", { name: `${tableLabel} table`, exact: true });
    await grid.waitFor();
    return grid;
  }

  /**
   * A toast in the "Notifications" region: save issues, refusals, conflicts and publish results.
   * `match` is text the toast contains (string or RegExp), or `{ title }` for its exact title.
   * Base UI keeps a high-priority (error) toast aria-hidden until it is focused and
   * announces it through a separate alert, so look inside toasts with `includeHidden`.
   */
  function toast(page, match) {
    const toasts = page.getByRole("region", { name: "Notifications", exact: true }).locator("[data-cms-toast]");
    return match && typeof match === "object" && "title" in match
      ? toasts.filter({ has: page.getByRole("heading", { name: match.title, exact: true, includeHidden: true }) })
      : toasts.filter({ hasText: match });
  }

  /** One of a toast's buttons (its actions, or "Dismiss notification"), by exact name. */
  function toastButton(page, match, name) {
    return toast(page, match).getByRole("button", { name, exact: true, includeHidden: true });
  }

  // CI uses disposable file data with no hosting account. These addresses
  // exercise destination selection while the individual tests intercept deploy.
  async function stubPublishing(page, { production = true, versionedStaging = false } = {}) {
    const stagingUrl = "https://preview-fixture.vercel.app";
    await page.route("**/api/cms/publishing", (route) => route.fulfill({
      json: { ok: true, data: {
        connected: true, rebuild: true, stagingUrl, status: "none", lastPublish: null,
        domains: production ? [{ name: "shop.example.test", primary: true, status: "valid", redirectTo: null, records: [] }] : [],
        ...(versionedStaging && {
          environments: { staging: { domains: [], repository: "example/site", branch: "main", version: "a".repeat(64) } }
        }),
        destinations: { staging: stagingUrl, production: production ? "https://shop.example.test" : null }
      } }
    }));
  }

  return { signIn, signInMock, openSection, openCollection, toast, toastButton, stubPublishing };
}
