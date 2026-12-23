// Small promises that are easy to lose without noticing: focus back on a dialog's
// opener, the typed-link warning before unpublishing, no sideways scroll on a narrow
// Members page, typing that doesn't redo the whole table or article, one read of the
// collection list, and a login form that doesn't wait for the rest of the app.
async page => {
  const env = page.cmsAuditEnv;
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(`${message}\nafter:\n${results.join('\n')}`); results.push(`PASS ${message}`); };
  const withPage = async (run, viewport = { width: 1440, height: 900 }) => {
    const ctx = await page.context().browser().newContext({ viewport });
    const p = await ctx.newPage();
    p.setDefaultTimeout(30000);
    try {
      await run(p);
    } finally {
      await ctx.close();
    }
  };
  const site = '/workspaces/fieldwork-studio/main';

  await withPage(async p => {
    let requests = 0;
    await p.route(/\/(screens\/client-workspaces\.tsx|assets\/client-workspaces-)/, route => { requests++; return route.abort(); });
    await p.goto(env.mock);
    await p.getByRole('textbox', { name: 'Email', exact: true }).waitFor();
    check(requests > 0, 'the login form shows without the dashboard and editor code');
  });

  await withPage(async p => {
    await env.signInMock(p, '/workspaces');
    const opener = p.getByRole('button', { name: 'New workspace', exact: true });
    await p.waitForTimeout(800);
    await opener.press('Enter');
    await p.getByRole('dialog').waitFor();
    await p.keyboard.press('Escape');
    await p.getByRole('dialog').waitFor({ state: 'hidden' });
    await p.waitForTimeout(300);
    check(await opener.evaluate(button => button === document.activeElement), 'closing a dialog puts focus back on the button that opened it');
  });

  await withPage(async p => {
    await env.signInMock(p, site);
    await p.getByRole('button', { name: /^Clients\s+\d+$/ }).click();
    await p.getByRole('grid', { name: 'Clients table' }).locator('[data-record-id]').first().click();
    await p.getByRole('button', { name: 'More actions' }).first().click();
    await p.getByRole('menuitem', { name: /^Unpublish/ }).click();
    const dialog = p.getByRole('alertdialog');
    await dialog.getByText(/will show as unavailable/).waitFor({ timeout: 5000 }).catch(() => {});
    check(/will show as unavailable/.test(await dialog.innerText()), 'unpublishing warns about typed links');
  });

  await withPage(async p => {
    await env.signInMock(p, '/workspaces/cedar-house/members');
    await p.getByRole('table').first().or(p.getByRole('columnheader').first()).first().waitFor();
    const scrolled = await p.evaluate(() => { window.scrollTo(500, 0); return window.scrollX; });
    check(scrolled === 0, `a narrow Members page doesn't scroll sideways (${scrolled})`);
  }, { width: 390, height: 844 });

  await withPage(async p => {
    await env.signInMock(p, site);
    await p.getByRole('button', { name: /^Authors\s+\d+$/ }).click();
    const rows = p.getByRole('grid').locator('[data-record-id]');
    await rows.first().waitFor();
    const counts = await p.getByRole('searchbox').evaluate(input => {
      const count = () => document.querySelectorAll('[role="grid"] [data-record-id]').length;
      const before = count();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, document.querySelector('[role="grid"] [data-record-id]').textContent.slice(0, 6));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return { before, atOnce: count() };
    });
    check(counts.before > 0 && counts.atOnce === counts.before, 'a keystroke in search is drawn before the rows are filtered');
    await p.waitForFunction(before => document.querySelectorAll('[role="grid"] [data-record-id]').length < before, counts.before);
  });

  // The sample data's own code, if it can't be fetched once, is asked for again.
  await withPage(async p => {
    let blocked = true;
    let requests = 0;
    await p.route(/\/(cms\/mock-adapter\.ts|assets\/mock-adapter-)/, route => { requests++; return blocked ? route.abort() : route.continue(); });
    await env.signInMock(p, site);
    const retry = p.getByRole('button', { name: /^(Try again|Retry)$/ }).first();
    await retry.waitFor();
    check(requests > 0, 'the sample data failed to load');
    blocked = false;
    await retry.click();
    await p.getByRole('grid').locator('[data-record-id]').first().waitFor({ timeout: 15000 }).catch(() => {});
    check(await p.getByRole('grid').locator('[data-record-id]').count() > 0, 'and loads when asked again');
  });

  // On the development server: it patches a source file, which a built site doesn't serve.
  await withPage(async p => {
    let patched = false;
    await p.route(/\/rich-text\/convert\.ts(\?|$)/, async route => {
      const response = await route.fetch();
      const source = await response.text();
      const body = source.replace(/export function docToBody\((\w+)\) \{/, (match, doc) => `${match}\n  window.__blocks = Math.max(window.__blocks || 0, ${doc}.content?.length || 0);`);
      patched = body !== source;
      await route.fulfill({ response, body });
    });
    await env.signIn(p);
    // Nothing typed here is saved.
    await p.route(/\/api\/cms\/collections\/articles\/records\//, route => (route.request().method() === 'PUT' ? route.abort() : route.continue()));
    const grid = await env.openCollection(p, 'Articles');
    await grid.locator('[data-record-id]').first().click();
    const body = p.locator('.ProseMirror').first();
    await body.waitFor();
    check(patched, 'the converter was patched to count what it serialises');
    check(await body.locator(':scope > *').count() > 1, 'the article has several blocks');
    await body.locator(':scope > p').first().click();
    await p.evaluate(() => { window.__blocks = 0; });
    await p.keyboard.type('abc');
    const blocks = await p.evaluate(() => window.__blocks);
    check(blocks === 1, `typing serialises only the block typed in (${blocks})`);
  });

  await withPage(async p => {
    let reads = 0;
    p.on('request', request => { if (request.method() === 'GET' && new URL(request.url()).pathname === '/api/cms/collections') reads++; });
    await env.signIn(p);
    await env.openCollection(p, 'Articles');
    await p.getByText('Maya Rosenberg').first().waitFor();
    await p.waitForTimeout(1500);
    check(reads <= 2, `naming references doesn't read the collection list again (the dev build mounts twice) (${reads})`);
  });

  return results.join('\n');
}
