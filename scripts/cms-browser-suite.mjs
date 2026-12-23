#!/usr/bin/env node
// Runs the CMS workflow audit's browser scripts headlessly against a running
// REST CMS + API, with the locally installed Chrome (playwright-core; no
// browser download). Each script is an `async page => …` expression that
// opens its own isolated context and returns or logs its PASS lines.
//
//   npm run test:browser                       # every script in the suite
//   npm run test:browser -- autosave status    # scripts whose name matches
//
// Env: CMS_URL (default http://localhost:5194), CMS_WORKSPACE (default "default"), CMS_SITE (default "main"),
// API_URL (http://localhost:5195), MOCK_URL (http://localhost:5193, a second Source on sample data,
// which the dashboard and builder scripts use),
// CHROME_CHANNEL (default "chrome"), CMS_AUDIT_OUT (default output/browser-suite, git-ignored:
// screenshots, and the last page of a failed script under failures/),
// CMS_SCRIPT_TIMEOUT_MS (default 300000 per script). Start the stack first, e.g. the API with
// CMS_DATA_BACKEND=file CMS_STORAGE_BACKEND=file CMS_AUTH_MODE=open and a
// disposable CMS_DATA_DIR, and the CMS with VITE_CMS_BACKEND=rest API_ORIGIN=….
// The mock is `npm run build -- --outDir output/mock-site` then
// `npx vite preview --outDir output/mock-site --port 5193 --strictPort`.
// CI does exactly this (.github/workflows/ci.yml, "Browser suite").
// The scripts create and delete their own fixtures; never point this at
// production data.
//
// Scripts sign in and move around a site with the helpers in
// cms-browser-helpers.mjs, which arrive on their env (env.signIn and friends).
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { cmsHelpers } from "./cms-browser-helpers.mjs";

const suiteDir = process.env.CMS_BROWSER_SUITE_DIR
  ? resolve(process.env.CMS_BROWSER_SUITE_DIR)
  : new URL("../docs/reviews/cms-workflow-audit/round-2/browser/", import.meta.url).pathname;
// Every script is self-contained; article-workflow runs last because it
// promotes the articles queue.
const defaultSuite = [
  "never-dirty.js",
  "autosave.js",
  "status-validation.js",
  "publish-actions.js",
  "publish-busy.js",
  "schedule-failures.js",
  "version-history.js",
  "editor-layout.js",
  "editor-parts.js",
  "switch-integrity.js",
  "site-features.js",
  "reference-replace.js",
  "focus.js",
  "minimum-width.js",
  "load-failures.js",
  "quality-guards.js",
  "stale-rows.js",
  "missing-code.js",
  "accessibility.js",
  "settings-publish.js",
  "bulk-refusal.js",
  "compact-editing.js",
  "reference-slug.js",
  "keyboard-flows.js",
  "long-menus.js",
  "order-fields.js",
  "render-counts.js",
  "async-races.js",
  "axe-screens.js",
  "settings-races.js",
  "unpublish.js",
  "field-reset.js",
  "editing-paste-slug-csv.js",
  "editing-paste-property.js",
  "editing-guards.js",
  "number-fields.js",
  "queue-navigation.js",
  "publication.js",
  "library-uploads.js",
  "upload-site-switch.js",
  "redirects.js",
  "plain-failures.js",
  "service-words.js",
  "dashboard-members.js",
  "dashboard-focus.js",
  "settings-leave.js",
  "save-waits.js",
  "builders.js",
  "article-workflow.js"
];

const filters = process.argv.slice(2);
const available = new Set((await readdir(suiteDir)).filter((name) => name.endsWith(".js")));
const suite = (filters.length ? [...available].sort() : defaultSuite).filter((name) => available.has(name) && (!filters.length || filters.some((filter) => name.includes(filter))));
if (!suite.length) throw new Error(`No browser scripts match: ${filters.join(", ") || suiteDir}`);
const workspace = encodeURIComponent(process.env.CMS_WORKSPACE ?? "default");
const site = encodeURIComponent(process.env.CMS_SITE ?? "main");
const cms = new URL(`/workspaces/${workspace}/${site}`, process.env.CMS_URL ?? "http://localhost:5194").toString();
// Always set, so no script falls back to an output folder of its own.
const out = process.env.CMS_AUDIT_OUT ? resolve(process.env.CMS_AUDIT_OUT) : new URL("../output/browser-suite/", import.meta.url).pathname;
await mkdir(out, { recursive: true });
const mock = process.env.MOCK_URL ?? "http://localhost:5193";
const env = { cms, mock, api: process.env.API_URL ?? "http://localhost:5195", tag: "suite", out, ...cmsHelpers({ cms, mock }) };
// A script stuck on a wait without its own timeout fails here instead of stalling the suite.
const scriptTimeout = Number(process.env.CMS_SCRIPT_TIMEOUT_MS ?? 300000);

const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL ?? "chrome", headless: true });
const failures = [];

// Scripts open (and close) their own contexts, so the page a failure left
// behind is gone by the time the error reaches us. Every context a script
// opens takes a last screenshot of its pages as it closes; a failed script's
// shots are written to <CMS_AUDIT_OUT>/failures/.
const openContext = browser.newContext.bind(browser);
let lastFrames = [];
let scriptContexts = [];
browser.newContext = async (...args) => {
  const context = await openContext(...args);
  scriptContexts.push(context);
  const close = context.close.bind(context);
  context.close = async (...closeArgs) => {
    for (const page of context.pages()) {
      if (page.isClosed()) continue;
      const shot = await page.screenshot({ timeout: 5000 }).catch(() => undefined);
      lastFrames.push({ url: page.url(), shot });
    }
    return close(...closeArgs);
  };
  return context;
};
const keepFrames = async (name, frames) => {
  const dir = join(env.out, "failures");
  await mkdir(dir, { recursive: true });
  return Promise.all(frames.map(async ({ url, shot }, index) => {
    const file = join(dir, `${name.replace(/\.js$/, "")}-${index + 1}.png`);
    if (shot) await writeFile(file, shot);
    return `  last page: ${url}${shot ? ` (${file})` : ""}`;
  }));
};

try {
  for (const name of suite) {
    const source = await readFile(join(suiteDir, name), "utf8");
    // Scripts are written for Playwright's run-code tool: one function expression.
    // Only the end is trimmed, so error positions are the file's own line numbers.
    const run = (0, eval)(`(${source.trimEnd().replace(/;$/, "")})`);
    lastFrames = [];
    scriptContexts = [];
    // The runner's own page only hands env over; it needs no last frame.
    const context = await openContext();
    const page = await context.newPage();
    page.cmsAuditEnv = env;
    const started = Date.now();
    try {
      let timer;
      const timedOut = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timed out after ${scriptTimeout / 1000}s`)), scriptTimeout);
      });
      const result = await Promise.race([run(page), timedOut]).catch(async (error) => {
        // Closing what the script left open takes its last frames and ends its pending waits.
        for (const opened of scriptContexts) await opened.close().catch(() => undefined);
        throw error;
      }).finally(() => clearTimeout(timer));
      const output = typeof result === "string" ? result : result?.results ?? result?.log ?? JSON.stringify(result ?? "", null, 2);
      const lines = Array.isArray(output) ? output.join("\n") : output;
      // Review scripts deliberately accumulate failures to expose every defect.
      // A resolved script with a FAIL line is still a failed verification.
      const failedChecks = String(lines).split(/\r?\n/).filter((line) => /^\s*FAIL\b/.test(line));
      if (failedChecks.length) {
        console.error(lines);
        throw new Error(`${failedChecks.length} failed assertion(s)`);
      }
      console.log(`\n✔ ${name} (${((Date.now() - started) / 1000).toFixed(1)}s)\n${lines}`);
    } catch (error) {
      failures.push(name);
      // The script's own frames, innermost first: a failed check() shows its line and the caller's.
      const lines = error instanceof Error ? [...new Set([...(error.stack ?? "").matchAll(/<anonymous>:(\d+):\d+/g)].map((match) => match[1]))] : [];
      console.error(`\n✖ ${name}${lines.length ? `:${lines.join(" ← ")}` : ""}: ${error instanceof Error ? error.message : String(error)}`);
      for (const frame of await keepFrames(name, lastFrames)) console.error(frame);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}

console.log(`\n${suite.length - failures.length}/${suite.length} scripts passed${failures.length ? ` — failed: ${failures.join(", ")}` : ""}`);
process.exitCode = failures.length ? 1 : 0;
