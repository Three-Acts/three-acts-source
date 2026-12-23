// The agency's and a workspace's settings tabs never lose edits silently: signing out
// asks too, and leaving during a save waits for it instead of offering to discard.
// Sample data: the save is held in the browser.
async page => {
  const env = page.cmsAuditEnv;
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(`${message}\nafter:\n${results.join('\n')}`); results.push(`PASS ${message}`); };
  for (const { path, name, field } of [
    { path: '/settings', name: 'agency', field: 'Agency name' },
    { path: '/workspaces/cedar-house/settings', name: 'workspace', field: 'Workspace name' }
  ]) {
    const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
    const p = await ctx.newPage();
    p.setDefaultTimeout(30000);
    try {
      // Lets the script keep a save in flight until it says so.
      await p.route(/\/mock-faults\.ts(\?|$)/, async route => {
        const response = await route.fetch();
        const body = (await response.text()).replace(/return method\.apply/, 'if (window.__hold && /^update/.test(String(name))) await new Promise((done) => { window.__release = done; });\n      return method.apply');
        await route.fulfill({ response, body });
      });
      await env.signInMock(p, path);
      const input = p.getByRole('textbox', { name: new RegExp(`^${field}`) });
      const dialog = p.getByRole('alertdialog', { name: 'Discard unsaved changes?', exact: true });
      const signOut = async () => {
        await p.getByRole('button', { name: /^Account/ }).click();
        await p.getByRole('menuitem', { name: 'Sign out', exact: true }).click();
      };
      await input.fill('Unsaved name');
      await signOut();
      await dialog.waitFor({ timeout: 5000 }).catch(() => {});
      check(await dialog.isVisible(), `${name}: signing out with unsaved changes asks first`);
      await dialog.getByRole('button', { name: 'Keep editing', exact: true }).click();
      check(await input.inputValue() === 'Unsaved name', `${name}: and keeps them`);

      await p.evaluate(() => { window.__hold = true; });
      await p.getByRole('button', { name: 'Save changes', exact: true }).click();
      await p.waitForFunction(() => window.__release);
      await signOut();
      await env.toast(p, 'Still saving').first().waitFor({ state: 'attached', timeout: 5000 });
      check(await dialog.count() === 0, `${name}: during a save, nothing offers to discard it`);
      await p.evaluate(() => window.__release());
      await p.getByRole('textbox', { name: 'Email', exact: true }).waitFor();
      check(true, `${name}: and signs out once it is saved`);
    } finally {
      await ctx.close();
    }
  }
  return results.join('\n');
}
