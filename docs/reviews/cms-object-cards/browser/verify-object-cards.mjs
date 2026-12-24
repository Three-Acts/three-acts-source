import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const cms = process.env.CMS_URL ?? "http://localhost:5204";
const out = "output/playwright/cms-object-cards";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const results = [];
const check = (condition, label, evidence = "") => {
  results.push({ result: condition ? "PASS" : "FAIL", label, evidence });
  if (!condition) throw new Error(`${label}${evidence ? ` (${evidence})` : ""}`);
};

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  await page.goto(cms);
  const email = page.getByRole("textbox", { name: "Email", exact: true });
  if (await email.isVisible().catch(() => false)) {
    await email.fill("object-card-r3@example.test");
    await page.getByRole("textbox", { name: "Password", exact: true }).fill("local");
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  }
  await page.getByRole("button", { name: /^Publish site/ }).waitFor({ timeout: 20000 });
  await page.getByRole("button", { name: /Composer examples/ }).first().click();
  await page.getByRole("grid", { name: "Composer examples table" }).waitFor({ timeout: 15000 });
  await page.getByRole("gridcell", { name: "Nested objects and repeatable results", exact: true }).click();
  await page.getByText("Repeatable result objects", { exact: true }).waitFor({ timeout: 15000 });
  const cards = page.locator('fieldset[aria-label^="Item "]');
  await page.locator('fieldset[aria-label="Item 2"]').waitFor();
  const measurements = await cards.evaluateAll((elements) => elements.map((element) => {
    const box = element.getBoundingClientRect();
    const header = element.querySelector("div");
    const head = header?.getBoundingClientRect();
    const childFields = [...element.querySelectorAll("input, textarea")].map((field) => {
      const rect = field.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return null;
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
    }).filter(Boolean);
    return {
      name: element.getAttribute("aria-label"),
      bounds: { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height },
      header: head ? { left: head.left, right: head.right, top: head.top, bottom: head.bottom } : null,
      childFields
    };
  }));
  check(measurements.length === 2 && measurements.every((item, index) => item.name === `Item ${index + 1}` && item.bounds.width > 400 && item.bounds.height > 100),
    "Seeded repeated objects render as full-width, content-height cards with Item N group names", JSON.stringify(measurements));
  check(await cards.nth(0).locator("div > span").isVisible() && await cards.nth(0).locator("div > span").textContent() === "Item 1" && await cards.nth(1).locator("div > span").textContent() === "Item 2",
    "Each card shows its item number in the header");
  check(await page.getByRole("button", { name: "Drag item 1 to reorder" }).isVisible() && await page.getByRole("button", { name: "Remove Repeatable result objects item 1" }).isVisible(),
    "Grip and remove actions remain in the card header");
  check(measurements.every((item) => item.childFields.length > 0 && item.childFields.every((field) => field.left >= item.bounds.left && field.right <= item.bounds.right && field.top >= item.bounds.top && field.bottom <= item.bounds.bottom)),
    "Object controls stay inside their card borders", JSON.stringify(measurements.map((item) => ({ name: item.name, bounds: item.bounds, children: item.childFields }))));
  await page.getByText("Repeatable result objects", { exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/composer-object-cards-desktop.png`, fullPage: true });
  await context.close();
} finally {
  await writeFile(`${out}/object-card-results.json`, `${JSON.stringify(results, null, 2)}\n`);
  await browser.close();
}
console.log(`${results.length} composer object-card assertions passed; artifacts: ${out}`);
