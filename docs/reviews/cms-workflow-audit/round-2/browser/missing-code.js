// Code that can't be fetched (offline, or an open tab after a new release) costs only
// the part that needed it: the rest of the screen stays, what is typed stays, focus
// lands on the message, and the part loads once the code can be fetched again, without
// a reload. A crash says truly what became of unsaved work. Nothing is saved.
async page => {
  const env = Object.assign({ cms: 'http://localhost:5194', email: 'missing-code@example.test', password: 'audit-local' }, globalThis.CMS_AUDIT_ENV || page.cmsAuditEnv || {});
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(`${message}\nafter:\n${results.join('\n')}`); results.push(`PASS ${message}`); };
  // The dev server's module or the build's hashed chunk.
  const chunk = name => new RegExp(`/${name}(\\.tsx|/index\\.ts|-[\\w-]+\\.js)`);
  const withPage = async (run, signIn = true) => {
    const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    try {
      if (signIn) await env.signIn(p, { email: env.email, password: env.password });
      await run(p);
    } finally {
      await ctx.close();
    }
  };
  const failed = p => p.getByRole('alert').filter({ hasText: /couldn’t load|Something went wrong here/ });
  const focusInMessage = p => p.evaluate(() => Boolean(document.activeElement?.closest('[data-failed-part]')));

  // A screen, and a part within one: blocked, then allowed again.
  for (const name of ['editor-pane', 'rich-text-editor']) {
    await withPage(async p => {
      let blocked = true;
      await p.route(chunk(name), route => (blocked ? route.abort() : route.continue()));
      const grid = await env.openCollection(p, 'Articles');
      await p.evaluate(() => { window.cmsStayed = true; });
      await grid.getByRole('row').nth(1).click();
      const card = failed(p).first();
      await card.waitFor();
      check(/couldn’t load/.test(await card.innerText()), `${name}: it says the part couldn’t load`);
      check(await p.getByRole('navigation', { name: 'Site', exact: true }).isVisible(), `${name}: the rest of the CMS stays`);
      check(await card.getByRole('button', { name: 'Reload', exact: true }).isVisible(), `${name}: reloading is offered`);
      if (name === 'editor-pane') check(await focusInMessage(p), `${name}: focus lands on the message`);
      if (name === 'rich-text-editor') check(await p.getByRole('textbox', { name: /^Title/ }).isVisible(), `${name}: the other fields stay editable`);
      // Still unreachable: trying again says so.
      await card.getByRole('button', { name: 'Try again', exact: true }).click();
      await failed(p).filter({ hasText: 'still couldn’t load' }).first().waitFor();
      check(true, `${name}: a second failure says to reload`);
      blocked = false;
      await failed(p).first().getByRole('button', { name: 'Try again', exact: true }).click();
      await (name === 'editor-pane' ? p.getByRole('textbox', { name: /^Title/ }) : p.locator('.ProseMirror').first()).waitFor();
      check(await failed(p).count() === 0, `${name}: it loads once it can be fetched`);
      check(await p.evaluate(() => window.cmsStayed === true && document.activeElement !== document.body), `${name}: without a reload, and focus is kept on screen`);
    });
  }

  // Leaving and coming back fetches again too.
  await withPage(async p => {
    let blocked = true;
    await p.route(chunk('assets-view'), route => (blocked ? route.abort() : route.continue()));
    await env.openSection(p, 'Assets');
    await failed(p).first().waitFor();
    blocked = false;
    await env.openSection(p, 'CMS');
    await env.openSection(p, 'Assets');
    await p.getByRole('heading', { name: /Assets/ }).first().waitFor();
    check(await failed(p).count() === 0, 'a screen that failed loads on the next visit');
  });

  // A dialog that can't load can be closed, and doesn't block another.
  await withPage(async p => {
    await p.route(chunk('collection-import'), route => route.abort());
    await env.openCollection(p, 'Articles');
    await p.getByRole('button', { name: 'Import', exact: true }).click();
    await failed(p).first().getByRole('button', { name: 'Close', exact: true }).click();
    check(await failed(p).count() === 0 && await p.getByRole('grid').first().isVisible(), 'a failed import screen closes back to the list');
    check(await p.evaluate(() => document.activeElement !== document.body), 'with focus left on it');
  });

  // A failed dialog stays with the area it was asked for in. Sample data, where forms can be managed.
  await withPage(async p => {
    await p.route(chunk('default-recipients-dialog'), route => route.abort());
    await env.signInMock(p, '/workspaces/cedar-house/main');
    await env.openSection(p, 'Forms');
    await p.getByRole('button', { name: 'Form options', exact: true }).click();
    await p.getByRole('menuitem', { name: 'Default email recipients…', exact: true }).click();
    await failed(p).first().waitFor();
    await env.openSection(p, 'CMS');
    await p.waitForTimeout(500);
    check(await failed(p).count() === 0, 'a failed dialog does not follow to another area');
  }, false);

  // A crash: what was typed in the record editor is kept, and it says so; elsewhere it says it may be lost.
  const crash = async (p, file, component, flag) => p.route(new RegExp(`/${file}\\.tsx(\\?|$)`), async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace(new RegExp(`export function ${component}\\(([\\s\\S]*?)\\) \\{`), match => `${match}\n  if (window.__crash === "${flag}") throw new Error("injected");`);
    await route.fulfill({ response, body });
  });
  await withPage(async p => {
    await crash(p, 'field-control', 'FieldControl', 'record');
    await env.signIn(p, { email: env.email, password: env.password });
    // Held back, so the edit is still unsaved when the editor breaks.
    await p.route('**/api/cms/collections/articles/records/*', route => (route.request().method() === 'PUT' ? route.abort() : route.continue()));
    const grid = await env.openCollection(p, 'Articles');
    await grid.getByRole('row').nth(1).click();
    const title = p.getByRole('textbox', { name: /^Title/ });
    await title.waitFor();
    await title.press('End');
    await p.keyboard.type(' kept');
    await p.evaluate(() => { window.__crash = 'record'; });
    await p.keyboard.type('!');
    const card = failed(p).first();
    await card.waitFor();
    check(/Your changes are kept/.test(await card.innerText()), 'a crashed record editor says the changes are kept');
    await p.evaluate(() => { window.__crash = ''; });
    await card.getByRole('button', { name: 'Try again', exact: true }).click();
    await title.waitFor();
    check(/ kept!$/.test(await title.inputValue()), 'and they are');
  }, false);
  await withPage(async p => {
    await crash(p, 'page-settings/fields', 'SeoTextField', 'settings');
    await env.signIn(p, { email: env.email, password: env.password });
    await env.openSection(p, 'Pages');
    const field = p.getByRole('textbox', { name: /title/i }).last();
    await field.waitFor();
    await field.press('End');
    await p.evaluate(() => { window.__crash = 'settings'; });
    await p.keyboard.type('x');
    const card = failed(p).first();
    await card.waitFor();
    check(/may be lost/.test(await card.innerText()) && !/browser asks/.test(await card.innerText()), 'crashed page settings say unsaved changes may be lost');
  }, false);
  return results.join('\n');
}
