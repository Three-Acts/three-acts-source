// Round-2 slice D, code-review F6/F8/F12 on the REST/file backend:
// - Redirects (Site → Redirects) renders through RecordEditor.Provider + parts
//   and the compound RecordsToolbar: toolbar controls, selection mode, open a
//   rule, explicit Save, Discard confirm. The edited rule is restored.
// - The confirm dialog keeps its own title through its close transition (it
//   never flips to "Delete …?").
// - A failed record fetch shows the error with Retry (not endless loading);
//   Retry loads the record.
async page => {
  const env = Object.assign({
    cms: 'http://localhost:5194',
    api: 'http://localhost:5195',
    out: '/Users/Craig/Developer/Projects/three-acts/output/playwright/cms-audit-r2/d-composition',
    tag: 'after',
    email: 'editor-parts@example.test',
    password: 'audit-local'
  }, globalThis.CMS_AUDIT_ENV || page.cmsAuditEnv || {});
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  page = await ctx.newPage();
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  const statusIs = label => page.waitForFunction(text => [...document.querySelectorAll('[role="status"]')].some(el => el.textContent === text), label, { timeout: 10000 });
  page.on('dialog', dialog => dialog.type() === 'beforeunload' ? dialog.accept() : dialog.dismiss());
  let headers;
  let restore = null;
  try {
    ({ headers } = await env.signIn(page, env));
    await page.getByRole('grid', { name: 'Articles table', exact: true }).waitFor();
    const redirectsBase = `${env.api}/api/cms/collections/redirect-rules/records`;

    // Redirects: compound toolbar + editor parts through a local source.
    await page.getByRole('navigation', { name: 'Site', exact: true }).getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Redirects', exact: true }).click();
    const toolbar = page.locator('header').filter({ has: page.getByRole('group', { name: 'Redirects actions', exact: true }) });
    await toolbar.waitFor();
    for (const name of ['Select', 'Export view', 'Import', 'New redirect']) check(await toolbar.getByRole('button', { name, exact: true }).count() === 1, `toolbar offers ${name}`);
    check(await toolbar.getByRole('heading', { name: 'Redirects', exact: true }).count() === 1 && await toolbar.getByRole('searchbox', { name: /search redirects/i }).or(toolbar.getByPlaceholder('Search redirects…')).count() >= 1, 'toolbar shows the title and search');
    await toolbar.getByRole('button', { name: 'Select', exact: true }).click();
    check(await toolbar.getByRole('heading', { name: 'Redirects', exact: true }).count() === 1 && await toolbar.getByRole('status').filter({ hasText: 'Select items' }).count() === 1 && await toolbar.getByRole('button', { name: 'Cancel', exact: true }).count() === 1, 'selection mode keeps the h1 and swaps in its own parts');
    await toolbar.getByRole('button', { name: 'Cancel', exact: true }).click();
    const firstRow = page.getByRole('grid').first().getByRole('row').nth(1);
    await firstRow.click();
    const notes = page.getByRole('textbox', { name: 'Notes', exact: true });
    await notes.waitFor();
    const save = page.getByRole('button', { name: 'Save', exact: true });
    check(await save.isDisabled(), 'explicit Save is offered and disabled while clean');
    const footer = page.locator('footer').filter({ has: page.getByRole('button', { name: 'Duplicate', exact: true }) });
    check(await footer.getByRole('button', { name: 'Duplicate', exact: true }).count() === 1 && await footer.getByRole('button', { name: 'Delete', exact: true }).count() === 1, 'footer parts render');
    const selected = page.getByRole('complementary', { name: 'Redirects', exact: true }).locator('button[aria-current="true"]');
    const source = await page.getByRole('textbox', { name: 'Source path' }).inputValue();
    const target = await page.getByRole('textbox', { name: 'Target URL' }).inputValue();
    const entry = await selected.innerText();
    check(entry.includes(source) && entry.includes(target), 'the selected rule shows source and target in the compact list');
    check(!(await page.locator('main').innerText()).includes('threeacts.dev/' + source), 'no retired source URL is offered');
    check(await footer.evaluate(node => node.closest('[data-scroll-viewport]')?.contains(node.previousElementSibling) &&
      node.previousElementSibling?.innerText.toLowerCase().includes('item details')), 'actions scroll with the record below Item details');
    const original = await notes.inputValue();
    const recordId = await page.evaluate(() => document.querySelector('code.break-all')?.textContent ?? null);
    restore = { recordId, original };
    await notes.fill(`${original} (r2 parts check)`);
    await statusIs('Unsaved changes');

    // F8: Discard confirm keeps its title while it closes.
    await page.getByRole('button', { name: 'Discard changes', exact: true }).click();
    const dialog = page.getByRole('alertdialog');
    await dialog.waitFor();
    check((await dialog.innerText()).includes('Discard unsaved changes?'), 'Discard asks for confirmation');
    const titlesDuringClose = page.evaluate(() => new Promise(resolve => {
      const seen = new Set();
      const sample = () => {
        const title = document.querySelector('[role="alertdialog"] h2')?.textContent;
        if (title) { seen.add(title); requestAnimationFrame(sample); } else resolve([...seen]);
      };
      sample();
    }));
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    const seen = await titlesDuringClose;
    check(seen.length > 0 && seen.every(title => title === 'Discard unsaved changes?'), `the dialog keeps its title through the close transition (${JSON.stringify(seen)})`);

    await save.click();
    await statusIs('Saved');
    if (recordId) {
      const saved = (await (await page.request.get(`${redirectsBase}/${recordId}`, { headers })).json()).data;
      check(saved.values.notes === `${original} (r2 parts check)`, 'explicit Save persisted through the local source');
    }
    await notes.fill(original);
    await save.click();
    await statusIs('Saved');
    restore = null;
    await page.screenshot({ path: `${env.out}/${env.tag}-redirects-editor.png` });
    await page.getByRole('button', { name: 'Back to table', exact: true }).click();
    await toolbar.waitFor();

    // F12: a failed record fetch shows the error with Retry.
    await page.getByRole('button', { name: 'CMS', exact: true }).click();
    await page.getByRole('grid', { name: 'Articles table', exact: true }).waitFor();
    const failPattern = '**/api/cms/collections/articles/records/*';
    let failing = true;
    await page.route(failPattern, route => (failing && route.request().method() === 'GET' ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'unavailable', message: 'Isolated audit: record read unavailable' } }) }) : route.continue()));
    await page.getByRole('gridcell', { name: 'Getting the most out of Field', exact: true }).click();
    const loadAlert = page.getByRole('alert').filter({ hasText: 'This record could not be loaded.' });
    await loadAlert.waitFor();
    check(await page.getByText('Loading record…', { exact: true }).count() === 0, 'no endless "Loading record…" after a failed fetch');
    await page.screenshot({ path: `${env.out}/${env.tag}-record-load-error.png` });
    failing = false;
    await loadAlert.getByRole('button', { name: 'Retry', exact: true }).click();
    await page.getByRole('textbox', { name: 'Title', exact: true }).waitFor();
    check(await page.getByRole('textbox', { name: 'Title', exact: true }).inputValue() === 'Getting the most out of Field', 'Retry loads the record');
    await page.unroute(failPattern);
    return { env: { cms: env.cms, api: env.api, tag: env.tag }, results };
  } finally {
    if (restore?.recordId && headers) {
      const base = `${env.api}/api/cms/collections/redirect-rules/records/${restore.recordId}`;
      const current = (await (await page.request.get(base, { headers })).json()).data;
      if (current && current.values.notes !== restore.original) await page.request.put(base, { headers, data: { expectedModifiedAt: current.modifiedAt, record: { ...current, values: { ...current.values, notes: restore.original } } } });
    }
    await ctx.close();
  }
}
