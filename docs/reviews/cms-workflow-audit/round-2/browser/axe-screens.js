// axe on each screen and dialog of the dashboard and a site, on the demo data.
// Every violation is listed; any one fails the run.
async page => {
  const env = page.cmsAuditEnv;
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const results = [];
  const found = [];
  // Off: `region` (Base UI's portalled popups), `label-title-only` (reads visible labels as titles),
  // `focus-order-semantics` (the grid's focusable rows and scroll areas) and `p-as-heading` (the search preview).
  async function axe(screen, popup) {
    await page.waitForTimeout(600);
    if (!await page.evaluate(() => Boolean(window.axe))) await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' });
    // Over a popup only the popup is looked at: what it covers was looked at without it.
    const violations = await page.evaluate(async selector => (await window.axe.run(selector ? { include: [selector] } : document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
      rules: {
        'label-content-name-mismatch': { enabled: true },
        region: { enabled: false }, 'label-title-only': { enabled: false }
      }
    })).violations.map(v => `${v.id}: ${v.nodes.slice(0, 2).map(n => n.html.slice(0, 120)).join(' | ')}`),
      popup ? '[role=dialog], [role=alertdialog], [role=menu]' : null);
    for (const violation of violations) found.push(`${screen}: ${violation}`);
    results.push(`PASS looked at ${screen}`);
  }
  const step = async (name, run, popup) => {
    try { await run(); await axe(name, popup); }
    catch (error) { found.push(`${name}: could not be reached: ${String(error.message).split('\n')[0]}`); }
    await page.keyboard.press('Escape').catch(() => {});
  };
  const button = name => page.getByRole('button', { name, exact: true });
  const go = path => page.goto(new URL(path, env.mock).toString());
  const ready = () => page.getByRole('heading', { level: 1 }).or(page.getByRole('grid')).first().waitFor({ timeout: 8000 }).catch(() => {});
  try {
    await page.goto(new URL('/workspaces', env.mock).toString());
    await page.getByRole('textbox', { name: 'Email', exact: true }).waitFor();
    await axe('sign in');
    await env.signInMock(page);

    for (const path of ['/workspaces', '/team', '/settings', '/workspaces/cedar-house', '/workspaces/cedar-house/members', '/workspaces/cedar-house/settings', '/workspaces/cedar-house/archived']) {
      await step(path, async () => { await go(path); await ready(); });
    }
    await step('New workspace', async () => { await go('/workspaces'); await button('New workspace').click(); await page.getByRole('dialog').waitFor(); }, true);
    await step('New site', async () => { await go('/workspaces/cedar-house'); await button('New site').first().click(); await page.getByRole('dialog').waitFor(); }, true);
    await step('account menu', async () => { await go('/workspaces'); await page.getByRole('button', { name: /^Account/ }).click(); await page.getByRole('menu').waitFor(); }, true);
    await step('notifications', async () => { await go('/workspaces'); await page.getByRole('button', { name: /^Notifications/ }).click(); await page.getByRole('dialog').waitFor(); }, true);
    await step('archive confirmation', async () => {
      await go('/workspaces/cedar-house');
      await page.getByRole('button', { name: /actions$/ }).last().click();
      await page.getByRole('menuitem', { name: 'Archive site…', exact: true }).click();
      await page.getByRole('alertdialog').waitFor();
    }, true);

    const site = async (section, hash) => {
      await go(`/workspaces/cedar-house/main${hash ?? ''}`);
      await page.getByRole('button', { name: /Switch site$/ }).waitFor();
      if (section) await env.openSection(page, section);
      await page.waitForTimeout(500);
    };
    for (const section of ['CMS', 'Pages', 'Assets', 'Forms', 'Ecommerce', 'People', 'Settings']) await step(section, () => site(section));
    await step('People count', async () => {
      await site('People');
      await page.getByRole('status').filter({ hasText: /\d+ (people|person)$/ }).first().waitFor({ state: 'attached' });
    });
    await step('record editor', async () => { await site('CMS'); await page.getByRole('grid').getByRole('row').nth(1).getByRole('gridcell').nth(1).click(); await button('Back to table').waitFor(); });
    await step('site switcher', async () => { await site(); await page.getByRole('button', { name: /Switch site$/ }).click(); await page.getByRole('menu').waitFor(); }, true);
    await step('Publish', async () => { await site(); await page.getByRole('button', { name: /^Publish/ }).first().click(); await page.getByRole('dialog').waitFor(); }, true);
    const settings = page.getByRole('navigation', { name: 'Settings sections', exact: true }).getByRole('button');
    await site('Settings');
    for (const name of (await settings.allInnerTexts()).map(text => text.trim()).filter(Boolean)) {
      await step(`Settings > ${name}`, async () => { await site('Settings'); await settings.filter({ hasText: name }).first().click(); });
    }
    await step('New collection', async () => { await site('CMS'); await page.getByRole('button', { name: 'New collection' }).click(); });
    await step('import', async () => {
      await site('Settings');
      await settings.filter({ hasText: 'Redirects' }).click();
      await button('Import').click();
      await page.locator('input[type=file]').setInputFiles({ name: 'rules.csv', mimeType: 'text/csv', buffer: Buffer.from('Source path,Target URL\n/a,/b\n') });
      await button('Continue').click();
    });
    await step('new form', async () => { await site('Forms'); await page.getByRole('button', { name: 'New form' }).click(); });

    for (const line of found) console.log(line);
    if (found.length) throw new Error(`${found.length} accessibility violations:\n${found.join('\n')}`);
    return { results };
  } finally {
    await ctx.close();
  }
}
