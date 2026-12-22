// Opt-in. Run against a disposable API, Source and the Web draft renderer.
async page => {
  const env = page.cmsAuditEnv;
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 950 } });
  const p = await ctx.newPage();
  const slug = 'preview-' + Date.now();
  const title = 'A weekend in the Cape Winelands';
  const results = [];
  const check = (ok, label) => {
    if (!ok) throw new Error(label);
    results.push('PASS ' + label);
  };
  const requests = [];
  p.on('request', request => {
    if (request.url().endsWith('/api/cms/preview')) requests.push(request.postDataJSON());
    if (request.url().endsWith('/api/cms/publish')) requests.push('publish');
  });
  const button = name => p.getByRole('button', { name, exact: true });
  const active = 'iframe:not([aria-hidden=true])';
  const frame = p.frameLocator(active);
  const ready = () => p.locator('main[aria-label="Site preview"][aria-busy=false]').waitFor({ timeout: 25000 });
  const articles = env.api + '/api/cms/collections/articles/records';
  let headers;
  try {
    ({ headers } = await env.signIn(p));
    await env.openCollection(p, 'Articles');
    await button('New Article').click();
    const field = name => p.getByRole('textbox', { name, exact: true });
    await field('Title').fill('First version');
    await field('Slug').fill(slug);
    await field('Excerpt').fill('From the mountain passes of Stellenbosch to the orchards of Franschhoek, a few favourite stops along the way.');
    await p.locator('[contenteditable="true"]').first().fill('We took the old road out of town before sunrise. By the time we reached the pass, the first light had reached the vineyards.');
    await field('Title').fill(title);
    const response = p.waitForResponse(res => res.url().endsWith('/api/cms/preview'), { timeout: 25000 });
    await button('Preview').click();
    const pickerElement = await p.getByRole('combobox', { name: 'Preview page' }).elementHandle();
    const refreshElement = await button('Refresh preview').elementHandle();
    const first = await response;
    if (!first.ok()) throw new Error('Preview returned ' + first.status() + ' ' + (await first.json()).error?.code);
    const data = (await first.json()).data;
    check(data.path === '/blog/' + slug, 'opens the newly saved article on its own Web route');
    await frame.locator('h1').filter({ hasText: title }).waitFor({ timeout: 7000 });
    check(await frame.locator('style').count() > 0, 'renders website styles and the latest title');
    check(await p.locator(active).getAttribute('sandbox') === 'allow-scripts' &&
      await frame.locator('iframe,script[src]').count() === 0 &&
      await frame.locator('script').evaluateAll(nodes => nodes.every(node => node.nonce.length === 32)) &&
      !await frame.locator('html').evaluate(el => el.inert), 'only trusted runtime scripts run in an opaque interactive sandbox');
    if (data.runtime) {
      await frame.locator('astro-island:not([ssr])').first().waitFor({ state: 'attached', timeout: 8000 });
      check(true, 'website components hydrate using the private build');
    }
    const header = p.locator('header').first();
    const picker = header.getByRole('combobox', { name: 'Preview page' });
    const refresh = header.getByRole('button', { name: 'Refresh preview' });
    const checkBar = async expectedWidth => {
      const [bar, select, icon, canvas] = await Promise.all([header, picker, refresh, p.locator(active)].map(item => item.boundingBox()));
      const innerWidth = await frame.locator('html').evaluate(() => window.innerWidth);
      check(canvas.width === expectedWidth && innerWidth === expectedWidth, 'website media queries see the selected ' + expectedWidth + 'px viewport');
      check(bar.height === 40 && canvas.y === bar.y + bar.height, 'preview starts immediately below the 40px top bar');
      check(Math.abs((select.x + icon.x + icon.width) / 2 - bar.width / 2) < 1 && select.y === icon.y, 'page picker and refresh share the centre of the top bar');
    };
    await checkBar(1280);
    await p.screenshot({ path: env.out + '/draft-desktop.png' });
    const resize = async (side, x, width) => {
      const grip = p.getByRole('slider', { name: 'Resize preview from ' + side });
      const box = await grip.boundingBox();
      await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await p.mouse.down();
      await p.mouse.move(x, box.y + box.height / 2, { steps: 5 });
      await p.mouse.up();
      await p.locator(`iframe[title$="${width} px"]`).waitFor({ timeout: 3000 });
      check(await p.locator(active).evaluate(el => el.clientWidth) === width, 'dragging the ' + side + ' edge sets the viewport to ' + width);
    };
    await resize('right', 800, 1024);
    await resize('left', 0, 1440);
    await p.setViewportSize({ width: 1500, height: 950 });
    await p.locator('iframe[title$="1500 px"]').waitFor({ timeout: 3000 });
    check(true, 'desktop at the edge follows the available space');
    await p.setViewportSize({ width: 1440, height: 950 });
    await p.getByLabel('Tablet, 768 px', { exact: true }).first().click();
    await p.locator('iframe[title$="768 px"]').waitFor();
    await checkBar(768);
    await p.screenshot({ path: env.out + '/draft-tablet.png' });
    await resize('right', 1330, 1023);
    await resize('left', 510, 768);
    await p.getByLabel('Mobile, 390 px', { exact: true }).first().click({ timeout: 4000 });
    await p.locator('iframe[title$="390 px"]').waitFor();
    check(requests.length === 1, 'resizes without rebuilding the preview');
    await checkBar(390);
    await p.screenshot({ path: env.out + '/draft-mobile.png' });
    await resize('right', 800, 320);
    await resize('right', 1240, 767);
    await button('Other devices').click();
    await p.getByRole('menuitemradio', { name: /Foldable · Open/ }).click();
    const size = () => p.locator(active).evaluate(el => [el.clientWidth, el.clientHeight].join('x'));
    check(await size() === '884x1104', 'foldable dimensions use CSS pixels even when scaled down');
    await button('Rotate device').click();
    check(await size() === '1104x884', 'rotate swaps the viewport dimensions');
    await p.getByLabel('Mobile, 767 px', { exact: true }).first().click();
    check(await size() === '767x910' && requests.length === 1, 'device switches remember the resized width without rebuilding');
    await p.setViewportSize({ width: 1024, height: 800 });
    await checkBar(767);
    check((await picker.innerText()).trim() === title, 'picker shows the working record title instead of the route');
    check(await picker.getByRole('img', { name: 'CMS item' }).count() === 1 &&
      await picker.getByRole('img', { name: 'Unpublished' }).count() === 1, 'the new CMS item and its unpublished state use separate accessible icons');
    await picker.click({ timeout: 5000 });
    const menu = p.getByRole('listbox');
    await menu.waitFor();
    const search = p.getByRole('combobox', { name: 'Search pages and collections' });
    const groups = menu.getByRole('group');
    const viewport = menu.locator('[data-scroll-viewport]');
    check(await search.evaluate(input => document.activeElement === input), 'the search field receives focus when the picker opens');
    check(await groups.first().getByText('Static pages', { exact: true }).count() === 1 &&
      await menu.getByRole('group', { name: 'Articles', exact: true }).count() === 1, 'static pages come before the CMS collection groups');
    check(await viewport.evaluate(el => el.clientHeight <= 392 && getComputedStyle(el).isolation === 'isolate'),
      'the page list scrolls below the search field with sticky headings isolated from the scrollbar');
    check(!(await p.getByRole('option').allTextContents()).some(label => label.trim().startsWith('/')), 'no raw paths in the page list');
    await search.fill('articles winelands');
    const selected = menu.locator('[role=option][aria-selected=true]');
    check(await groups.count() === 1 && await selected.innerText() === title && await selected.locator('svg').count() === 2 &&
      await selected.evaluate(el => getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)'),
      'matching a collection and title keeps the selected page and both icons');
    await search.fill('no matching results zzz');
    check(await p.getByText('No matching pages').isVisible() && !await groups.count(), 'an empty search has no empty group headings');
    await button('Clear search').click();
    check(await search.inputValue() === '' && await groups.count() > 1, 'clearing the query restores every group');
    await p.screenshot({ path: env.out + '/draft-menu.png', animations: 'disabled' });
    await search.fill('Journal');
    await p.getByRole('option').filter({ hasText: /^Journal$/ }).click({ timeout: 5000 });
    await ready();
    await frame.locator('body').filter({ hasText: title }).waitFor({ timeout: 25000 });
    check(requests.at(-1).path === '/blog' && requests.at(-1).target?.recordId === requests[0].target.recordId,
      'the page picker shows the same unpublished article on the journal index');
    await frame.getByRole('link').filter({ hasText: title }).first().click();
    await frame.locator('h1').filter({ hasText: title }).waitFor({ timeout: 25000 });
    check(requests.length === 3 && requests.at(-1).path === '/blog/' + slug &&
      requests.at(-1).target?.recordId === requests[0].target.recordId && (await picker.innerText()).trim() === title,
      'a website link opens the private article and keeps the picker and draft target in sync');
    const previous = await p.locator(active).elementHandle();
    await button('Refresh preview').click();
    check(await previous.isVisible() && await pickerElement.isVisible() && await refreshElement.isVisible(),
      'refresh retains the rendered website and the original page controls');
    await ready();
    check(await pickerElement.isVisible() && await refreshElement.isVisible() && !await previous.isVisible(),
      'only the website is replaced after the new page is ready');
    await frame.locator('body').filter({ hasText: title }).waitFor({ timeout: 25000 });
    check(requests.length === 4, 'refresh requests a fresh snapshot');
    await button('Back to editing').click();
    check(await field('Title').inputValue() === title, 'keeps the editor open with the saved value');
    await field('Title').fill('After the harvest');
    await button('Preview').click();
    await frame.locator('h1').filter({ hasText: 'After the harvest' }).waitFor({ timeout: 25000 });
    check(requests.length === 5, 'rebuilds with new edits after returning from preview');
    const publicResult = await p.request.get(env.api + '/api/content/collections/articles/records');
    check(publicResult.ok() && !(await publicResult.text()).includes(slug) && !requests.includes('publish'), 'does not publish or expose the private draft');
    // Exercise a custom compiled page module independently of the template's Astro islands.
    const entry = '/_astro/size-slider.js';
    const moduleText = `const slider = document.querySelector('input');
      slider.addEventListener('input', () => { document.querySelector('output').textContent = slider.value; });`;
    await p.route('**/api/cms/preview', route => route.fulfill({ json: { ok: true, data: {
      assetOrigin: data.assetOrigin, path: '/', paths: ['/'],
      html: '<head><script type="module" src="' + entry + '"></script></head>' +
        '<body><details><summary>Sizes</summary><input type="range" value="40"><output></output></details></body>',
      runtime: { modules: { [entry]: btoa(moduleText) }, scripts: [] }
    } } }), { times: 1 });
    await button('Refresh preview').click();
    await ready();
    await frame.locator('summary').click();
    await frame.getByRole('slider').press('ArrowRight');
    check(await frame.locator('output').innerText() === '41', 'custom page modules bind to parsed controls inside a working accordion');
    // The editor's frame policy also applies to navigation requested by website code.
    const blocked = p.evaluate(() => new Promise(resolve => {
      document.addEventListener('securitypolicyviolation', event => {
        if (event.effectiveDirective === 'frame-src') resolve(event.blockedURI);
      });
      setTimeout(() => resolve(''), 3000);
    }));
    const destination = new URL('/preview-navigation-test', p.url()).href;
    await frame.locator('body').evaluate((_, url) => window.location.assign(url), destination);
    check(await blocked === destination, 'the parent blocks the frame from navigating directly to a served page');
    // Simulate a large custom collection without needing thousands of API records.
    const reports = Array.from({ length: 1250 }, (_, i) => ({
      path: '/archive/' + i, label: 'Report ' + String(i).padStart(4, '0'),
      kind: 'cms', collectionId: 'reports', collectionLabel: 'Annual reports', publishStatus: 'draft'
    }));
    await p.route('**/api/cms/preview', route => {
      const path = route.request().postDataJSON().path ?? '/';
      return route.fulfill({ json: { ok: true, data: {
        assetOrigin: data.assetOrigin, path, paths: ['/', ...reports.map(item => item.path)],
        pages: reports, html: '<body>Archive</body>'
      } } });
    });
    await button('Refresh preview').click();
    await ready();
    await picker.click();
    check(await search.inputValue() === '' && await menu.getByRole('option').count() < 50 &&
      await viewport.evaluate(el => el.scrollHeight > 30000), 'a fresh search opens with only a window of the 1,250 CMS items mounted');
    await search.fill('Annual reports');
    for (let i = 0; i < 30; i++) await search.press('ArrowDown');
    check(await viewport.evaluate(el => el.scrollTop > 0) &&
      await search.evaluate(input => document.getElementById(input.getAttribute('aria-activedescendant'))?.innerText === 'Report 0030'),
      'keyboard navigation scrolls to items beyond the initial window');
    await search.fill('1249');
    await search.press('Enter');
    await ready();
    check(requests.at(-1).path === '/archive/1249' && (await picker.innerText()).trim() === 'Report 1249',
      'Enter opens the last item in a large collection without paging through it');
    // A temporary renderer error retains the draft. Losing permission must clear it.
    const failOnce = (status, code) => p.route('**/api/cms/preview', route => route.fulfill({
      status, json: { ok: false, error: { code, message: 'Private renderer diagnostic' } }
    }), { times: 1 });
    await failOnce(503, 'unavailable');
    await refresh.click();
    await button('Retry').waitFor();
    check(await p.locator(active).isVisible() && (await picker.innerText()).trim() === 'Report 1249',
      'a transient rendering error keeps the previous page and the selected title');
    await failOnce(403, 'forbidden');
    await button('Retry').click();
    await p.getByRole('heading', { name: 'Preview access required' }).waitFor();
    check(await p.locator(active).count() === 0 && !await picker.isEnabled() && !(await picker.innerText()).includes('Report'),
      'a denied retry removes the private frame and clears the page picker');
    return { results: results.join('\n') };
  } finally {
    if (headers) {
      const rows = (await (await p.request.get(articles, { headers })).json()).data?.records ?? [];
      for (const row of rows.filter(r => r.values.slug === slug)) await p.request.delete(articles + '/' + row.id, { headers });
    }
    await ctx.close();
  }
}
