// Keyboard focus stays on something after the dashboard replaces what had it:
// a retry, a refused sign-in, a new workspace and an archived site.
async page => {
  const env = page.cmsAuditEnv;
  const ctx = await page.context().browser().newContext({ viewport: { width: 1280, height: 800 } });
  page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  const focused = () => page.evaluate(() => {
    const element = document.activeElement;
    return !element || element === document.body ? '' : (element.textContent || element.getAttribute('aria-label') || element.tagName).trim().slice(0, 60);
  });
  // Focus settles once a closing dialog has let go.
  const settled = async () => { await page.waitForTimeout(600); return focused(); };
  const button = name => page.getByRole('button', { name, exact: true });
  try {
    await page.goto(env.cms);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill('dashboard-focus@example.test');
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill('not-the-password');
    await page.route('**/api/auth/**', route => route.fulfill({ status: 502, body: 'Bad gateway' }));
    await button('Log in').focus();
    await page.keyboard.press('Enter');
    await page.getByRole('alert').waitFor();
    check(await settled() === 'Log in', 'a failed sign-in leaves focus on “Log in”');
    await page.unroute('**/api/auth/**');

    await env.signInMock(page);
    for (const [path, method, title] of [['/workspaces', 'workspaces', 'Workspaces couldn’t load'], ['/team', 'team', 'The team couldn’t load']]) {
      await page.evaluate(name => sessionStorage.setItem('three-acts:mock-fail', name), method);
      await page.goto(new URL(path, env.mock).toString());
      await page.getByRole('heading', { name: title }).waitFor();
      for (const attempt of ['fails', 'works']) {
        if (attempt === 'works') await page.evaluate(() => sessionStorage.removeItem('three-acts:mock-fail'));
        await button('Try again').focus();
        await page.keyboard.press('Enter');
        if (attempt === 'works') await page.getByRole('heading', { name: title }).waitFor({ state: 'detached' });
        check(await settled() !== '', `${path}: focus stays on the page when a retry ${attempt}`);
      }
    }

    await page.goto(new URL('/workspaces', env.mock).toString());
    await button('New workspace').click();
    const dialog = page.getByRole('dialog', { name: /New workspace/ });
    await dialog.getByRole('textbox', { name: /name/i }).first().fill('Focus Studio');
    await dialog.getByRole('button', { name: /^Create/ }).focus();
    await page.keyboard.press('Enter');
    await page.waitForURL('**/workspaces/focus-studio');
    await dialog.waitFor({ state: 'detached' });
    check(await settled() !== '', 'focus stays on the page after creating a workspace');

    await page.goto(new URL('/workspaces/cedar-house', env.mock).toString());
    const actions = page.getByRole('button', { name: /actions$/ });
    await actions.first().waitFor();
    const cards = await actions.count();
    await actions.last().focus();
    await page.keyboard.press('Enter');
    await page.getByRole('menuitem', { name: 'Archive site…', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: /^Archive/ }).focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(count => document.querySelectorAll('button[aria-label$="actions"]').length < count, cards);
    check(await settled() !== '', 'focus stays on the page after archiving a site');
    return { results };
  } finally {
    await ctx.close();
  }
}
