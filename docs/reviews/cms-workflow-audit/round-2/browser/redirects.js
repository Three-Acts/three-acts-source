// Redirects: a new rule is saved, a second rule for the same address is
// explained, moving on while a save is on its way waits for it, and the rules
// are deleted again.
async page => {
  const env = page.cmsAuditEnv;
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  const from = `/suite-old-${Date.now().toString(36)}`;
  const base = `${env.api}/api/cms/collections/redirect-rules/records`;
  let headers;
  const rules = async () => (await (await page.request.get(base, { headers })).json()).data.records;
  const before = new Set();
  try {
    ({ headers } = await env.signIn(page));
    for (const rule of await rules()) before.add(rule.id);
    await env.openSection(page, 'Settings');
    await page.getByRole('navigation', { name: 'Settings sections', exact: true }).getByRole('button', { name: 'Redirects', exact: true }).click();
    const source = page.getByRole('textbox', { name: 'Source path', exact: true });
    const target = page.getByRole('textbox', { name: 'Target URL', exact: true });
    const save = page.getByRole('button', { name: 'Save', exact: true });
    const saved = () => page.waitForResponse(response => response.request().method() === 'PUT' && response.url().includes('/redirect-rules/records/'));

    // A new rule that is left without ever being saved goes away again.
    const count = (await rules()).length;
    for (const typed of ['', '/never-saved']) {
      const created = page.waitForResponse(response => response.request().method() === 'POST' && response.url().includes('/redirect-rules/records'));
      await page.getByRole('button', { name: /^New redirect$/i }).first().click();
      await created;
      if (typed) await source.fill(typed);
      const deleted = page.waitForResponse(response => response.request().method() === 'DELETE', { timeout: 10000 });
      await page.getByRole('button', { name: 'Back to table', exact: true }).click();
      if (typed) await page.getByRole('alertdialog').getByRole('button', { name: /^Discard/ }).click();
      await deleted;
    }
    check((await rules()).length === count, 'a new rule left unsaved, typed in or not, is not kept');

    await page.getByRole('button', { name: 'New redirect', exact: true }).click();
    await source.fill(from);
    await target.fill('/about');
    let answered = saved();
    await save.click();
    check((await answered).ok() && (await rules()).some(rule => rule.values.fromPath === from || Object.values(rule.values).includes(from)), 'a new redirect is saved');

    await page.getByRole('button', { name: 'New Redirect', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('input') && [...document.querySelectorAll('input')].some(input => input.value === ''));
    await source.fill(from);
    await target.fill('/contact');
    answered = saved();
    await save.click();
    check(!(await answered).ok(), 'a second rule for the same address is refused');
    await source.fill(`${from}-two`);

    // Leaving while the save is on its way: no offer to discard what can't be called back.
    let release;
    const held = new Promise(resolve => { release = resolve; });
    await page.route('**/api/cms/collections/redirect-rules/records/*', async route => {
      if (route.request().method() === 'PUT') await held;
      await route.continue();
    });
    answered = saved();
    await save.click();
    await page.getByRole('navigation', { name: 'Site', exact: true }).getByRole('button', { name: 'CMS', exact: true }).click();
    await env.toast(page, { title: 'Still saving…' }).waitFor();
    check(await page.getByRole('alertdialog').count() === 0, 'leaving during a save waits instead of offering to discard');
    release();
    await answered;
    await page.getByRole('navigation', { name: 'Collections: collections', exact: true }).waitFor();
    check((await rules()).some(rule => Object.values(rule.values).includes(`${from}-two`)), 'and moves on once it is saved');
    await page.screenshot({ path: `${env.out}/redirects.png` });

    // An import that saves some rows and refuses others shows the saved ones.
    await env.openSection(page, 'Settings');
    await page.getByRole('navigation', { name: 'Settings sections', exact: true }).getByRole('button', { name: 'Redirects', exact: true }).click();
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await page.locator('input[type=file]').setInputFiles({ name: 'rules.csv', mimeType: 'text/csv', buffer: Buffer.from(`Source path,Target URL\n${from}-csv,/about\n${from} bad,/about\n`) });
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: /^Import 2 / }).click();
    await env.toast(page, 'row was imported').first().waitFor({ state: 'attached' });
    check(true, 'a partly refused import says what was saved');
    // The import screen's own Cancel; the list behind it must already hold the saved row.
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    const row = page.getByRole('gridcell', { name: `${from}-csv` }).or(page.getByRole('row').filter({ hasText: `${from}-csv` })).first();
    await row.waitFor({ timeout: 5000 }).catch(() => {});
    check(await row.isVisible(), 'and the list shows the saved rows without a reload');
    return { results };
  } finally {
    if (headers) for (const rule of await rules()) if (!before.has(rule.id)) await page.request.delete(`${base}/${rule.id}`, { headers });
    await ctx.close();
  }
}
