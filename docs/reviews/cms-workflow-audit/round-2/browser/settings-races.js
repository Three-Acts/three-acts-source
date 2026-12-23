// Round-1 settings-race characterisation (docs/reviews/cms-workflow-audit/browser/settings-races.js),
// parameterised for round 2. Settings keep explicit Save in round 2, so the
// assertions are unchanged. Configure with globalThis.CMS_AUDIT_ENV (see
// async-races.js); defaults target the original built preview (5186 / 5185).
// Always runs in an isolated browser context.
//
// Site shell (dd89e90, ca94115): pages live in the site's Pages section, listed by
// name only; a save conflict is a toast whose "Reload latest" asks for confirmation.
async page => {
  const env = Object.assign({
    cms: 'http://localhost:5186',
    api: 'http://localhost:5185',
    out: '/Users/Craig/Developer/Projects/three-acts/output/playwright/cms-audit-r2/d-composition',
    tag: 'baseline',
    email: 'race-review@example.test',
    password: 'audit-local'
  }, globalThis.CMS_AUDIT_ENV || page.cmsAuditEnv || {});
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  page = await ctx.newPage();
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  page.on('dialog', dialog => dialog.type() === 'beforeunload' ? dialog.accept() : dialog.dismiss());
  try {
    const { headers } = await env.signIn(page, { email: env.email, password: env.password });
    const base = `${env.api}/api/cms/collections/page-settings/records`;
    // Use actual template routes on the disposable CI site. Changelog is unpublished.
    // About is edited locally only. Restore the Changelog fixture after the race.
    const pages = (await (await page.request.get(base, { headers })).json()).data.records;
    const a = pages.find(record => record.values.pagePath === '/changelog' && record.publishStatus === 'not_published');
    if (!a || a.values.pageName !== 'Changelog') throw new Error('Expected the disposable Changelog seed.');
    const routes = [];
    const releases = [];
    // The Pages panel lists pages by name. Page A's entry is whichever copy of A the panel
    // last held, so it is matched with or without the late save's name.
    const pageButton = name => page.getByRole('navigation', { name: 'Pages', exact: true }).getByRole('button', { name, exact: true });
    const pageA = () => page.getByRole('navigation', { name: 'Pages', exact: true }).getByRole('button', { name: /^Changelog( saved)?$/ });
    // The dirty-page guard; named, so an error toast (also an alertdialog) never matches it.
    const dialog = page.getByRole('alertdialog', { name: 'Discard unsaved changes?', exact: true });
    try {
      await env.openSection(page, 'Pages');
      await pageButton('Changelog').click();
      await page.getByRole('region', { name: 'Changelog settings', exact: true }).waitFor();
      let releaseSave;
      const saveHold = new Promise(resolve => { releaseSave = resolve; releases.push(resolve); });
      let saveIntercepted;
      const saveStarted = new Promise(resolve => { saveIntercepted = resolve; });
      const savePattern = `**/api/cms/collections/page-settings/records/${a.id}`;
      let saveRequests = 0;
      const saveHandler = async route => {
        if (route.request().method() !== 'PUT') return route.continue();
        saveRequests++;
        const response = await route.fetch();
        saveIntercepted();
        await saveHold;
        await route.fulfill({ response }).catch(() => {});
      };
      await page.route(savePattern, saveHandler); routes.push([savePattern, saveHandler]);
      await page.getByRole('textbox', { name: 'Page name', exact: true }).fill('Changelog saved');
      await page.getByRole('button', { name: 'Save', exact: true }).dblclick();
      await saveStarted;
      const pending = page.getByRole('button', { name: 'Saving…', exact: true });
      check(await pending.isDisabled() && await pending.evaluate(button => document.activeElement === button), 'pending Save stays focused and disabled');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Space');
      await page.keyboard.press('Control+s');
      await page.keyboard.press('Tab');
      check(await pending.evaluate(button => button.disabled && document.activeElement !== button), 'Tab leaves Save natively disabled');
      check(saveRequests === 1, 'double click and keyboard activation send only one save');
      await pageButton('About').click();
      await dialog.getByRole('button', { name: 'Discard changes', exact: true }).click();
      await page.getByRole('region', { name: 'About settings', exact: true }).waitFor();
      await page.getByRole('textbox', { name: 'Page name', exact: true }).fill('About unsaved');
      const saved = page.waitForResponse(response => response.url().endsWith(`/records/${a.id}`) && response.request().method() === 'PUT');
      releaseSave(); await saved;
      await page.waitForTimeout(100);
      check(await page.getByRole('textbox', { name: 'Page name', exact: true }).inputValue() === 'About unsaved', 'late page A save preserves page B values');
      await pageA().click();
      await dialog.waitFor();
      check(await dialog.count() === 1, 'late page A save preserves B dirty navigation guard');
      await dialog.getByRole('button', { name: 'Keep editing', exact: true }).click();
      await page.screenshot({ path: `${env.out}/${env.tag}-race-settings-save.png` });
      await page.unroute(savePattern, saveHandler);

      await pageA().click();
      await dialog.getByRole('button', { name: 'Discard changes', exact: true }).click();
      await page.getByRole('region', { name: /^Changelog( saved)? settings$/ }).waitFor();
      const currentA = (await (await page.request.get(`${base}/${a.id}`, { headers })).json()).data;
      const changed = await (await page.request.put(`${base}/${a.id}`, { headers, data: { expectedModifiedAt: currentA.modifiedAt, record: { ...currentA, values: { ...currentA.values, metaTitle: 'Concurrent saved title' } } } })).json();
      check(changed.ok, 'concurrent local page update succeeds');
      await page.getByRole('textbox', { name: 'Meta title', exact: true }).fill('Stale local title');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      // The conflict is a toast (ca94115) whose tone-matched action is Reload latest.
      const conflictToast = env.toast(page, 'changed elsewhere');
      const reloadLatest = conflictToast.getByRole('button', { name: 'Reload latest', exact: true, includeHidden: true });
      await reloadLatest.waitFor();
      let releaseReload;
      const reloadHold = new Promise(resolve => { releaseReload = resolve; releases.push(resolve); });
      let reloadIntercepted;
      const reloadStarted = new Promise(resolve => { reloadIntercepted = resolve; });
      const reloadPattern = `**/api/cms/collections/page-settings/records/${a.id}`;
      const reloadHandler = async route => {
        if (route.request().method() !== 'GET') return route.continue();
        const response = await route.fetch(); reloadIntercepted(); await reloadHold; await route.fulfill({ response }).catch(() => {});
      };
      await page.route(reloadPattern, reloadHandler); routes.push([reloadPattern, reloadHandler]);
      await reloadLatest.click();
      // The recovery action asks for confirmation (it replaces unsaved edits): accept it.
      await page.getByRole('alertdialog', { name: 'Reload the latest version?', exact: true }).getByRole('button', { name: 'Reload latest', exact: true }).click();
      await reloadStarted;
      await pageButton('About').click();
      await dialog.getByRole('button', { name: 'Discard changes', exact: true }).click();
      await page.getByRole('region', { name: 'About settings', exact: true }).waitFor();
      await page.getByRole('textbox', { name: 'Page name', exact: true }).fill('About during reload');
      const reloaded = page.waitForResponse(response => response.url().endsWith(`/records/${a.id}`) && response.request().method() === 'GET');
      releaseReload(); await reloaded; await page.waitForTimeout(100);
      check(await page.getByRole('textbox', { name: 'Page name', exact: true }).inputValue() === 'About during reload', 'late page A reload cannot replace page B edits');
      await pageA().click();
      await dialog.waitFor();
      check(await dialog.count() === 1, 'late page A reload keeps B dirty navigation guard');
      await dialog.getByRole('button', { name: 'Keep editing', exact: true }).click();
      await page.screenshot({ path: `${env.out}/${env.tag}-race-settings-reload.png` });
      return { env: { cms: env.cms, api: env.api, tag: env.tag }, results };
    } finally {
      for (const release of releases) release();
      for (const [pattern, handler] of routes) await page.unroute(pattern, handler).catch(() => {});
      const latest = (await (await page.request.get(`${base}/${a.id}`, { headers })).json()).data;
      const restored = await page.request.put(`${base}/${a.id}`, { headers, data: { expectedModifiedAt: latest.modifiedAt, record: a } });
      if (!restored.ok()) throw new Error('Could not restore the Changelog seed.');
    }
  } finally {
    await ctx.close();
  }
}
