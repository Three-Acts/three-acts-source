// Keyboard focus is never dropped to the page, errors are announced on their
// fields, switches stay readable in forced colours and what can't be done says so. Creates one article and deletes it again.
async page => {
  const env = Object.assign({ cms: 'http://localhost:5194', api: 'http://localhost:5195', email: 'suite@example.test', password: 'audit-local' }, globalThis.CMS_AUDIT_ENV || page.cmsAuditEnv || {});
  const results = [];
  const check = (condition, message) => { results.push(`${condition ? 'PASS' : 'FAIL'} ${message}`); };
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const focused = () => p.evaluate(() => {
    const e = document.activeElement;
    return e === document.body ? 'BODY' : `${e.tagName} ${(e.getAttribute('aria-label') || e.labels?.[0]?.textContent || e.textContent || '').trim().slice(0, 40)}`;
  });
  // Focus moves a frame after what was focused goes.
  const settle = () => p.waitForTimeout(600);
  const press = async locator => { await locator.focus(); await p.keyboard.press('Enter'); await settle(); };
  const button = name => p.getByRole('button', { name, exact: true });
  const run = async (label, step) => { try { await step(); } catch (error) { check(false, `${label}: ${error.message.split('\n')[0]}`); } };
  try {
    const { headers } = await env.signIn(p, { email: env.email, password: env.password });
    await env.openCollection(p, 'Articles');

    await run('import', async () => {
      await press(button('Import'));
      await button('Cancel').first().waitFor();
      check(await focused() !== 'BODY', `opening Import keeps focus on the screen (${await focused()})`);
      await press(button('Cancel').first());
      check(await focused() === 'BUTTON Import', `cancelling Import returns to the Import button (${await focused()})`);
    });

    await run('article', async () => {
      await press(p.getByRole('button', { name: /^New article$/i }).first());
      const title = p.getByRole('textbox', { name: /^Title/ });
      await title.waitFor();
      await title.fill(`Keyboard check ${Date.now()}`);
      await button('Queue to publish').click();
      const body = p.locator('.ProseMirror');
      await p.locator('[data-field-error]').filter({ hasText: /Body/ }).waitFor({ timeout: 30000 });
      const state = await body.evaluate(el => ({
        invalid: el.getAttribute('aria-invalid'),
        described: (el.getAttribute('aria-describedby') ?? '').split(' ').map(id => document.getElementById(id)?.textContent ?? '').join(' ')
      }));
      check(state.invalid === 'true', 'a rich-text body in error is marked invalid');
      check(/Body/.test(state.described), `and described by its message (${state.described.trim()})`);
      await body.fill('Some words');
      await settle();
      check(await body.getAttribute('aria-invalid') === null, 'and no longer once it has text');
      // Gone again through the API: this check is not about deleting.
      const listed = await ctx.request.get(`${env.api}/api/cms/collections/articles/records`, { headers });
      for (const record of (await listed.json()).data.records.filter(row => row.values.title.startsWith('Keyboard check'))) {
        await ctx.request.delete(`${env.api}/api/cms/collections/articles/records/${record.id}`, { headers });
      }
    });

    await run('switch', async () => {
      await p.goto(env.cms);
      await p.reload();
      const discounts = await env.openCollection(p, 'Discounts');
      await discounts.getByRole('row').nth(1).click();
      await p.emulateMedia({ forcedColors: 'active' });
      const toggle = p.getByRole('switch').first();
      await toggle.waitFor();
      const shot = async () => (await toggle.screenshot()).toString('base64');
      const before = await shot();
      await toggle.click();
      await settle();
      check(before !== await shot(), 'forced colours: a switch looks different on and off');
      await toggle.click();
      await settle();
      await p.emulateMedia({ forcedColors: 'none' });
    });

    await run('redirect', async () => {
      await p.goto(`${env.cms}#settings`);
      await p.reload();
      await button('Redirects').click();
      const rules = async () => (await (await ctx.request.get(`${env.api}/api/cms/collections/redirect-rules/records`, { headers })).json()).data.records.map(row => row.id);
      const kept = await rules();
      await press(p.getByRole('button', { name: /^New redirect/i }));
      check(await focused() !== 'BODY', `a new redirect takes focus (${await focused()})`);
      for (const id of (await rules()).filter(id => !kept.includes(id))) await ctx.request.delete(`${env.api}/api/cms/collections/redirect-rules/records/${id}`, { headers });
    });

    await run('copy', async () => {
      await p.goto(`${env.cms}#assets`);
      await p.reload();
      const tiles = p.locator('ul li button');
      await p.getByRole('button', { name: /^Upload/ }).first().waitFor();
      if (!await tiles.count()) {
        await p.locator('input[type=file]').first().setInputFiles({ name: 'keyboard.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
        await tiles.first().waitFor();
      }
      await p.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('refused')) } });
        document.execCommand = () => false;
      });
      await press(tiles.first());
      const panel = p.getByRole('complementary', { name: /details$/ });
      await panel.getByRole('button', { name: 'Copy link', exact: true }).click();
      await env.toast(p, 'copy the link').first().waitFor({ timeout: 5000 }).then(
        () => check(true, 'a link that can’t be copied says so'), () => check(false, 'a link that can’t be copied says so'));
      await press(panel.getByRole('button', { name: 'Close details', exact: true }));
      check(await focused() !== 'BODY', `closing the asset panel returns focus (${await focused()})`);
    });

    await run('favicon', async () => {
      await p.goto(`${env.cms}#settings`);
      await p.reload();
      await button('General').click().catch(() => undefined);
      await p.locator('input[type=file]').first().waitFor({ state: 'attached' });
      const unnamed = await p.locator('input[type=file]').evaluateAll(inputs => inputs.filter(input => input.getAttribute('aria-hidden') !== 'true' && !input.getAttribute('aria-label') && !input.labels?.length).length);
      check(unnamed === 0, 'no file input is nameless');
    });

    await run('small window', async () => {
      await p.goto(env.cms);
      await p.getByRole('navigation', { name: 'Site', exact: true }).waitFor();
      await p.setViewportSize({ width: 900, height: 800 });
      const barrier = p.getByRole('alertdialog', { name: 'This window is too small for the CMS' });
      await barrier.waitFor();
      check(/zoom out/i.test(await barrier.innerText()), 'the small-window message mentions zooming out');
      await p.setViewportSize({ width: 1440, height: 900 });
    });
  } finally {
    await ctx.close();
  }
  return { results };
}
