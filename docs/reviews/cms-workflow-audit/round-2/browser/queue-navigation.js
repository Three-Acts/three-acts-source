// Mark four existing records queued in this browser only. Opening a queued
// item must navigate to its real editor without publishing or losing edits.
async page => {
  const env = page.cmsAuditEnv;
  const context = await page.context().browser().newContext({ viewport: { width: 1360, height: 900 } });
  const p = await context.newPage();
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push('PASS ' + message); };
  const button = name => p.getByRole('button', { name, exact: true });
  const field = name => p.getByRole('textbox', { name, exact: true });
  const review = p.getByRole('dialog', { name: 'Publish site', exact: true });
  const queue = review.getByRole('button', { name: 'Queued changes (4)', exact: true });
  const writes = [];
  try {
    await env.stubPublishing(p, { production: false, versionedStaging: true });
    const { headers } = await env.signIn(p);
    const selected = new Map();
    for (const id of ['articles', 'products', 'page-settings', 'site-settings']) {
      const response = await p.request.get(env.api + '/api/cms/collections/' + id + '/records', { headers });
      const rows = (await response.json()).data.records;
      const record = id === 'page-settings' ? rows.find(row => row.values.pagePath !== '/') : rows[0];
      selected.set(id, { ...record, publishStatus: 'queued_to_publish' });
    }
    await p.route('**/api/cms/collections', async route => {
      const response = await route.fetch();
      const json = await response.json();
      for (const collection of json.data) collection.queuedCount = Number(selected.has(collection.id));
      await route.fulfill({ response, json });
    });
    await p.route('**/api/cms/collections/*/records?*', async route => {
      const url = new URL(route.request().url());
      const record = selected.get(url.pathname.split('/').at(-2));
      if (!record || !url.searchParams.has('offset')) return route.continue();
      await route.fulfill({ json: { ok: true, data: { records: [record], total: 1 } } });
    });
    await p.route('**/api/cms/preview', route => route.fulfill({
      json: { ok: true, data: { html: '<html><head></head><body>Preview</body></html>', path: '/', paths: ['/'], assetOrigin: env.cms.split('/workspaces/')[0] } }
    }));
    await p.route('**/api/**', route => {
      const { pathname } = new URL(route.request().url());
      if (route.request().method() === 'GET' || pathname === '/api/cms/preview') return route.fallback();
      writes.push(pathname);
      return route.abort();
    });
    const open = async title => {
      await button('Publish site').click();
      await queue.click();
      await review.getByRole('button').filter({ has: p.getByText(title, { exact: true }) }).click();
      await review.waitFor({ state: 'hidden' });
    };
    const pageName = selected.get('page-settings').values.pageName;
    const article = selected.get('articles').values.title;
    const product = selected.get('products').values.title;
    const siteName = selected.get('site-settings').values.siteName;
    await button('Publish site').click();
    await queue.waitFor();
    check(await review.getByRole('checkbox', { name: 'Production' }).isDisabled(), 'a disconnected destination disables Production');
    check(await review.getByRole('link').count() === 1, 'only staging links to a website');
    await queue.click();
    const chooseAll = review.getByRole('checkbox', { name: 'Select all queued changes' });
    await chooseAll.uncheck();
    const confirm = review.getByRole('button', { name: 'Publish', exact: true });
    check(await confirm.isDisabled(), 'clearing a non-empty queue selection cannot trigger a rebuild');
    const one = review.getByRole('checkbox', { name: /^Include / }).first();
    await one.focus();
    await p.keyboard.press('Space');
    check(await confirm.isEnabled() && await review.getByText('1 of 4 selected').isVisible(),
      'keyboard selection scopes publication to one item');
    await queue.click();
    await queue.click();
    check(await one.isChecked(), 'collapsing the queue preserves its selection');
    await review.getByRole('button', { name: 'Cancel' }).click();
    await review.waitFor({ state: 'hidden' });
    await env.openSection(p, 'Pages');
    await field('Meta title').waitFor();
    await open(pageName);
    await p.getByRole('region', { name: pageName + ' settings', exact: true }).waitFor();
    check(await field('Meta title').inputValue() === selected.get('page-settings').values.metaTitle, 'a page link selects the requested page while Pages is already open');
    await field('Meta title').fill('Keep this unsaved title');
    await open(article);
    const guard = p.getByRole('alertdialog', { name: 'Discard unsaved changes?' });
    await guard.getByRole('button', { name: 'Keep editing' }).click();
    check(await field('Meta title').inputValue() === 'Keep this unsaved title', 'cancelling protects unsaved page edits');
    await open(article);
    await guard.getByRole('button', { name: 'Discard changes' }).click();
    check(await field('Title').inputValue() === article, 'confirming navigation opens the requested CMS record');
    await button('Preview').click();
    await p.locator('iframe').waitFor();
    await open(product);
    await p.locator('iframe').waitFor({ state: 'hidden' });
    check(await field('Title').inputValue() === product && new URL(p.url()).hash === '#ecommerce', 'a product link exits preview and opens Ecommerce');
    await env.openSection(p, 'Settings');
    await p.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'Publishing' }).click();
    await open(siteName);
    check(await field('Site name').inputValue() === siteName, 'site settings open on the General editor');
    check(!writes.length, 'queue navigation performs no writes');
    return { results };
  } finally {
    await context.close();
  }
}
