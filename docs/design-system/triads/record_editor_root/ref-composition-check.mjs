import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const taskDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(taskDir, '../../../..');
const temporaryHtml = join(repoRoot, 'root-ref-both-check.html');
const temporaryTsx = join(repoRoot, 'src/__root_ref_harness__.tsx');
const harnessHtml = join(taskDir, 'root-ref-harness.html');
const harnessTsx = join(taskDir, 'root-ref-harness.tsx');
const sourceFiles = [
  'src/components/editor/record-editor.tsx',
  'src/components/editor/record-editor-layout.tsx'
];
const reportPath = join(taskDir, 'ref-verifier-test.json');
const startedAt = new Date().toISOString();
const pageErrors = [];
const viteLogs = [];
let vite;
let browser;
let page;
let fixturesCreated = false;
let viteStopped = false;
let report = { schemaVersion: 1, task: 'record_editor_root', role: 'independent verifier', status: 'FAIL', startedAt };

function delay(ms) {
  return new Promise(resolveDelay => setTimeout(resolveDelay, ms));
}

async function findPort() {
  const server = createServer();
  const port = await new Promise((resolvePort, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') return reject(new Error('Could not allocate a loopback port'));
      server.close(error => error ? reject(error) : resolvePort(address.port));
    });
  });
  return port;
}

async function waitForServer(url, child, maxMs = 20000) {
  const deadline = Date.now() + maxMs;
  let lastError = 'not ready';
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) throw new Error(`Vite exited before serving (${child.exitCode ?? child.signalCode}); ${viteLogs.join('').slice(-2000)}`);
    try {
      const response = await fetch(url);
      if (response.ok) return;
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await delay(100);
  }
  throw new Error(`Vite did not become ready: ${lastError}; ${viteLogs.join('').slice(-2000)}`);
}

async function stopVite() {
  if (!vite || vite.exitCode !== null || vite.signalCode !== null) {
    viteStopped = true;
    return;
  }
  const exited = new Promise(resolveExit => vite.once('exit', resolveExit));
  vite.kill('SIGTERM');
  const result = await Promise.race([exited.then(() => 'exited'), delay(2500).then(() => 'timeout')]);
  if (result === 'timeout' && vite.exitCode === null && vite.signalCode === null) {
    vite.kill('SIGKILL');
    await Promise.race([exited, delay(2500)]);
  }
  viteStopped = vite.exitCode !== null || vite.signalCode !== null;
}

try {
  const [html, tsx] = await Promise.all([readFile(harnessHtml, 'utf8'), readFile(harnessTsx, 'utf8')]);
  try {
    await readFile(temporaryHtml);
    throw new Error(`Refusing to overwrite existing temporary file: ${temporaryHtml}`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  try {
    await readFile(temporaryTsx);
    throw new Error(`Refusing to overwrite existing temporary file: ${temporaryTsx}`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await writeFile(temporaryHtml, html);
  await writeFile(temporaryTsx, tsx);
  fixturesCreated = true;

  const port = await findPort();
  vite = spawn(process.execPath, [join(repoRoot, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: repoRoot,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  vite.stdout.on('data', chunk => viteLogs.push(String(chunk)));
  vite.stderr.on('data', chunk => viteLogs.push(String(chunk)));
  vite.on('error', error => viteLogs.push(`\nVite process error: ${error.message}`));
  const baseUrl = `http://127.0.0.1:${port}`;
  await waitForServer(`${baseUrl}/root-ref-both-check.html`, vite);

  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await browser.newPage();
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(`${baseUrl}/root-ref-both-check.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.rootCheckReady === true, null, { timeout: 15000 });

  await page.evaluate(() => window.mountObjectRef());
  await page.waitForFunction(() => window.objectRef?.current && document.activeElement?.id === 'object-focus-target' && window.focusIntentConsumed === 1, null, { timeout: 15000 });
  const objectRef = await page.evaluate(() => {
    const section = document.querySelector('section[aria-label="Object editor"]');
    return {
      attachedToRenderedSection: window.objectRef.current === section,
      internalFocusIntentReachedChild: document.activeElement?.id === 'object-focus-target',
      nativeAriaAndDataPropsPreserved: section?.getAttribute('aria-label') === 'Object editor' && section?.getAttribute('data-test-ref') === 'object',
      focusIntentConsumed: window.focusIntentConsumed
    };
  });
  await page.evaluate(() => window.unmountRootCheck());
  await page.waitForFunction(() => window.objectRef.current === null, null, { timeout: 5000 });
  objectRef.detachedOnUnmount = await page.evaluate(() => window.objectRef.current === null);

  await page.evaluate(() => window.mountCallbackRef());
  await page.waitForFunction(() => window.callbackNodes?.[0] && document.activeElement?.id === 'callback-focus-target' && window.focusIntentConsumed === 2, null, { timeout: 15000 });
  const callbackRef = await page.evaluate(() => {
    const section = document.querySelector('section[aria-label="Callback editor"]');
    return {
      attachedToRenderedSection: window.callbackNodes[0] === section,
      internalFocusIntentReachedChild: document.activeElement?.id === 'callback-focus-target',
      nativeAriaAndDataPropsPreserved: section?.getAttribute('aria-label') === 'Callback editor' && section?.getAttribute('data-test-ref') === 'callback',
      focusIntentConsumed: window.focusIntentConsumed
    };
  });
  await page.evaluate(() => window.unmountRootCheck());
  await page.waitForFunction(() => window.callbackCalls?.includes(null), null, { timeout: 5000 });
  callbackRef.callbackSequence = await page.evaluate(() => window.callbackCalls);
  callbackRef.detachedOnUnmount = callbackRef.callbackSequence.at(-1) === null;

  const checks = { objectRef, callbackRef, pageErrors };
  const passed = objectRef.attachedToRenderedSection && objectRef.internalFocusIntentReachedChild && objectRef.nativeAriaAndDataPropsPreserved && objectRef.focusIntentConsumed === 1 && objectRef.detachedOnUnmount
    && callbackRef.attachedToRenderedSection && callbackRef.internalFocusIntentReachedChild && callbackRef.nativeAriaAndDataPropsPreserved && callbackRef.focusIntentConsumed === 2 && callbackRef.detachedOnUnmount
    && callbackRef.callbackSequence[0] === 'section' && callbackRef.callbackSequence.at(-1) === null && pageErrors.length === 0;
  const sourceHashes = Object.fromEntries(await Promise.all(sourceFiles.map(async path => [path, createHash('sha256').update(await readFile(join(repoRoot, path))).digest('hex')])));
  report = {
    schemaVersion: 1,
    task: 'record_editor_root',
    role: 'independent verifier',
    status: passed ? 'PASS' : 'FAIL',
    startedAt,
    finishedAt: new Date().toISOString(),
    method: 'Self-contained temporary Vite + Playwright Chrome harness mounted the real RecordEditor.Provider and RecordEditor.Root with selected-record source and heading focus intent.',
    sourceHashes,
    checks,
    cleanup: { temporaryHarnessFilesRemoved: true, viteServerStopped: false },
    runner: 'docs/design-system/triads/record_editor_root/ref-composition-check.mjs'
  };
  if (!passed) process.exitCode = 1;
} catch (error) {
  report = { ...report, status: 'FAIL', error: error instanceof Error ? error.stack ?? error.message : String(error), pageErrors, viteLogs: viteLogs.join('').slice(-4000) };
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(error => { report.cleanupError = `Browser close: ${error.message}`; });
  await stopVite().catch(error => { report.cleanupError = `${report.cleanupError ? `${report.cleanupError}; ` : ''}Vite stop: ${error.message}`; });
  if (fixturesCreated) await Promise.all([rm(temporaryHtml, { force: true }), rm(temporaryTsx, { force: true })]).catch(error => { report.cleanupError = `${report.cleanupError ? `${report.cleanupError}; ` : ''}Fixture cleanup: ${error.message}`; });
  report.cleanup = { ...(report.cleanup ?? {}), temporaryHarnessFilesRemoved: fixturesCreated ? !(await Promise.allSettled([readFile(temporaryHtml), readFile(temporaryTsx)]).then(results => results.some(result => result.status === 'fulfilled'))) : true, viteServerStopped: viteStopped };
  report.finishedAt ??= new Date().toISOString();
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
}
