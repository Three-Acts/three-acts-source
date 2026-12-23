// A library upload that fails after someone has moved to another site is said there,
// with the file and the site it was meant for. Sample data: the upload is held and
// then failed by the mock's own switches.
async page => {
  const env = page.cmsAuditEnv;
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(30000);
  try {
    await env.signInMock(p, '/workspaces/fieldwork-studio/main');
    const nav = p.getByRole('navigation', { name: 'Site', exact: true });
    await nav.getByRole('button', { name: 'Assets', exact: true }).click();
    await p.getByRole('list', { name: 'All assets', exact: true }).waitFor();
    await p.evaluate(() => sessionStorage.setItem('three-acts:mock-hold', 'storage.uploadAsset'));
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpA2QAAAABJRU5ErkJggg==', 'base64');
    await p.locator('input[type="file"][multiple]').setInputFiles({ name: 'left-behind.png', mimeType: 'image/png', buffer: png });
    await p.getByText('Uploading…', { exact: true }).waitFor();
    const switcher = p.getByRole('button', { name: /Switch site$/ });
    const from = (await switcher.getAttribute('aria-label')).match(/ \/ (.*)\. Switch site$/)[1];
    await switcher.click();
    await p.getByRole('menuitem').or(p.getByRole('menuitemradio')).filter({ hasNotText: from }).first().click();
    await p.waitForFunction(name => !document.querySelector(`button[aria-label$=" / ${name}. Switch site"]`) && document.querySelector('button[aria-label$=". Switch site"]'), from);
    await p.evaluate(() => {
      sessionStorage.setItem('three-acts:mock-fail', 'storage.uploadAsset');
      sessionStorage.removeItem('three-acts:mock-hold');
    });
    const told = env.toast(p, `left-behind.png didn’t upload to ${from}`).first();
    await told.waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});
    check(await told.count() === 1, 'the other site says which file didn’t upload, and where it was going');
    return results.join('\n');
  } finally {
    await ctx.close();
  }
}
