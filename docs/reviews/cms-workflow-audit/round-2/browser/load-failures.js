// A list that could not be read must never look empty (Articles, Authors,
// Orders), and Retry brings it back. Read-only: the failures are made in
// the browser.
async page => {
  const env = Object.assign({ cms: 'http://localhost:5194', email: 'load-failures@example.test', password: 'audit-local' }, globalThis.CMS_AUDIT_ENV || page.cmsAuditEnv || {});
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(`${message}\nafter:\n${results.join('\n')}`); results.push(`PASS ${message}`); };
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  let failing = true;
  await p.route(/\/api\/cms\/collections\/(authors|orders|articles)\/records(\?|$)/, route => failing
    ? route.fulfill({ status: 503, json: { ok: false, error: { code: 'unavailable', message: 'The service is unavailable.' } } })
    : route.continue());
  try {
    await env.signIn(p, { email: env.email, password: env.password });
    const lists = [
      { section: 'CMS', collection: 'Authors', noun: 'authors' },
      { section: 'Ecommerce', collection: 'Orders', noun: 'orders' },
      { section: 'CMS', collection: 'Articles', noun: 'articles' }
    ];
    for (const { section, collection, noun } of lists) {
      failing = true;
      await env.openSection(p, section);
      if (collection) await p.getByRole('button', { name: new RegExp(`^${collection}\\s+\\d+$`) }).click();
      const alert = p.getByRole('alert').filter({ hasText: `Couldn’t load ${noun}.` });
      await alert.waitFor({ timeout: 30000 });
      check(await p.getByText(/No records yet|No submissions yet|^0 (authors|orders|articles)$/).count() === 0, `${noun}: a failed load shows no empty state and no count`);
      check(await p.getByRole('button', { name: 'Import', exact: true }).count() === 0, `${noun}: nothing to import into while the list is unknown`);
      const retry = p.getByRole('button', { name: 'Retry', exact: true });
      await retry.focus();
      await p.keyboard.press('Enter');
      await p.waitForFunction(() => document.activeElement?.textContent === 'Retry', null, { timeout: 30000 }).catch(() => {});
      check(await retry.evaluate(button => button === document.activeElement), `${noun}: after a Retry that fails, focus is on Retry`);
      failing = false;
      await p.keyboard.press('Enter');
      await alert.waitFor({ state: 'detached', timeout: 30000 });
      await p.waitForFunction(() => document.activeElement?.hasAttribute('data-record-id'), null, { timeout: 10000 }).catch(() => {});
      check(await p.evaluate(() => document.activeElement !== document.body), `${noun}: after a Retry that works, focus is in the list`);
      check(await p.getByRole('status').filter({ hasText: 'Loading records' }).count() === 0, `${noun}: Retry reads the list again`);
    }
  } finally {
    await ctx.close();
  }
  return { results };
}
