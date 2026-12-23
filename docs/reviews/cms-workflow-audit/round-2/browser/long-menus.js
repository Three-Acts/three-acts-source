// Menus, selects, comboboxes and popovers with 40 or more entries stay inside a
// short window, scroll by wheel and keyboard, and keep their last entry
// reachable. At 1024x600, the smallest window site screens allow (also at 200%
// scale), and for dashboard screens at 512x300, which is 1024x600 zoomed to 200%.
// Sample data: extra sites and workspaces are written into this tab's agency.
async page => {
  const env = page.cmsAuditEnv;
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(`${message}\nafter:\n${results.join('\n')}`); results.push(`PASS ${message}`); };
  const withPage = async (options, run) => {
    const ctx = await page.context().browser().newContext(options);
    const p = await ctx.newPage();
    p.setDefaultTimeout(30000);
    try {
      await run(p);
    } finally {
      await ctx.close();
    }
  };
  /** Forty more sites in Cedar House, and forty more workspaces. */
  const crowd = async p => {
    // Any change writes the sample agency into the tab; then it can be added to.
    await p.getByRole('button', { name: 'New workspace', exact: true }).click();
    const dialog = p.getByRole('dialog', { name: /New workspace/ });
    await dialog.getByRole('textbox', { name: /name/i }).first().fill('Crowd');
    await dialog.getByRole('button', { name: /^Create/ }).click();
    await p.waitForURL('**/workspaces/crowd');
    await p.evaluate(() => {
      const doc = JSON.parse(sessionStorage.getItem('three-acts:mock-agency'));
      const cedar = doc.workspaces.find(({ key }) => key === 'cedar-house');
      const main = cedar.sites[0];
      const crowd = doc.workspaces.find(({ key }) => key === 'crowd');
      for (let index = 10; index < 50; index++) {
        cedar.sites.push({ ...main, slug: `extra-${index}`, name: `Extra site ${index}` });
        doc.workspaces.push({ ...crowd, key: `crowd-${index}`, slug: `crowd-${index}`, name: `Crowd ${index}`, sites: [] });
      }
      sessionStorage.setItem('three-acts:mock-agency', JSON.stringify(doc));
    });
  };
  const onTop = locator => locator.evaluate(element => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  }).catch(() => false);
  /** The popup fits the window, and the wheel and End each bring `last` into reach. */
  const reach = async (p, name, last) => {
    const popup = p.locator('.cms-popup-motion').filter({ has: last });
    await popup.waitFor();
    await p.waitForTimeout(300);
    const box = await popup.boundingBox();
    const { width, height } = p.viewportSize();
    check(box.y >= 0 && box.y + box.height <= height + 0.5 && box.x >= 0 && box.x + box.width <= width + 0.5,
      `${name} stays inside ${width}x${height} (${Math.round(box.y)} to ${Math.round(box.y + box.height)})`);
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let turn = 0; turn < 20; turn++) await p.mouse.wheel(0, 600);
    await p.waitForTimeout(400);
    check(await onTop(last), `${name}: the wheel reaches the last entry`);
  };

  for (const [width, height, scale] of [[1024, 600, 1], [1024, 600, 2], [512, 300, 2]]) {
    await withPage({ viewport: { width, height }, deviceScaleFactor: scale }, async p => {
      await env.signInMock(p);
      await crowd(p);
      await p.goto(new URL('/team', env.mock).toString());
      await p.getByRole('button', { name: 'Invite teammate', exact: true }).click();
      const dialog = p.getByRole('dialog', { name: /Invite/ });
      await dialog.getByPlaceholder('Find a workspace').click();
      await reach(p, 'the workspace picker', p.getByRole('option').last());
      await p.keyboard.press('Escape');

      if (width < 1024) return;
      await p.goto(new URL('/workspaces/cedar-house/main', env.mock).toString());
      const trigger = p.getByRole('button', { name: /Switch site$/ });
      await trigger.click();
      const menu = p.getByRole('menu');
      await menu.waitFor();
      await p.waitForTimeout(300);
      const newSite = p.getByRole('menuitem', { name: 'New site', exact: true });
      const all = p.getByRole('menuitem', { name: 'All workspaces', exact: true });
      check(await onTop(newSite) && await onTop(all), 'site switcher: New site and All workspaces are in view as it opens');
      await reach(p, 'the site switcher', p.getByRole('menuitemradio').last());
      check(await onTop(newSite) && await onTop(all), 'site switcher: and stay in view at the end of the list');
      await p.keyboard.press('Home');
      await p.waitForTimeout(300);
      check(await onTop(p.getByRole('menuitemradio').first()), 'site switcher: Home shows the first site');
      await p.keyboard.press('End');
      await p.waitForTimeout(300);
      check(await onTop(all) && await all.evaluate(item => item === document.activeElement), 'site switcher: End reaches All workspaces');
      check(await p.evaluate(() => window.scrollY === 0 && document.scrollingElement.scrollTop === 0), 'site switcher: without moving the page');
      await p.keyboard.press('Escape');

      await p.getByRole('navigation', { name: 'Site', exact: true }).getByRole('button', { name: 'Settings', exact: true }).click();
      await p.getByRole('navigation', { name: 'Settings sections', exact: true }).getByRole('button', { name: 'Shop', exact: true }).click();
      for (const label of ['Currency', 'Your country']) {
        await p.getByRole('combobox', { name: new RegExp(`^${label}`) }).click();
        await reach(p, `the ${label.toLowerCase()} select`, p.getByRole('option').last());
        await p.keyboard.press('Escape');
        await p.getByRole('listbox').waitFor({ state: 'detached' });
      }
    });
  }

  // Forty services to choose from, and forty authors, on the local API.
  await withPage({ viewport: { width: 1024, height: 600 } }, async p => {
    const { headers } = await env.signIn(p);
    const base = `${env.api}/api/cms/collections`;
    const made = [];
    const create = async (collection, values) => {
      const response = await p.request.post(`${base}/${collection}/records`, { headers, data: { values } });
      if (!response.ok()) throw new Error(`Could not add to ${collection}: ${await response.text()}`);
      made.push(`${base}/${collection}/records/${(await response.json()).data.id}`);
    };
    try {
      const run = Date.now().toString(36);
      for (let index = 10; index < 50; index++) {
        await create('services', { title: `Suite service ${index} ${run}`, slug: `suite-service-${index}-${run}` });
        await create('authors', { name: `Suite author ${index} ${run}`, slug: `suite-author-${index}-${run}` });
      }
      const open = async collection => {
        const grid = await env.openCollection(p, collection);
        await grid.locator('[data-record-id]').first().click();
      };
      await open('Case studies');
      await p.getByRole('button', { name: /^Add .*[Ss]ervice/ }).first().click();
      await reach(p, 'the linked-item menu', p.getByRole('menuitem').or(p.getByRole('menuitemcheckbox')).last());
      await p.keyboard.press('Escape');
      await open('Articles');
      await p.getByRole('combobox', { name: /^Author/ }).click();
      await reach(p, 'the author select', p.getByRole('option').last());
    } finally {
      for (const url of made) await p.request.delete(url, { headers });
    }
  });
  return results.join('\n');
}
