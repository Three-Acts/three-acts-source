// A list never shows another list's rows under its heading: switching forms (which
// share one collection) is watched at every DOM change, not only once it settles.
// On Source's sample data (env.mock).
async page => {
  const env = page.cmsAuditEnv;
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  try {
    await env.signInMock(page, '/workspaces/fieldwork-studio/main');
    await env.openSection(page, 'Forms');
    const names = ['Contact', 'Newsletter'];
    const forms = names.map(name => page.getByRole('button', { name: new RegExp(`^${name}\\s*\\d+$`) }));
    const rows = () => page.locator('main [role="grid"] [data-record-id]').evaluateAll(all => all.map(row => row.dataset.recordId));
    const owned = {};
    for (let index = 0; index < 2; index++) {
      await forms[index].click();
      await page.getByRole('heading', { level: 1, name: names[index] }).waitFor();
      await page.locator('main [role="grid"] [data-record-id]').first().waitFor();
      await page.waitForTimeout(300);
      owned[names[index]] = await rows();
    }
    check(!owned[names[0]].some(id => owned[names[1]].includes(id)), 'the two forms hold different submissions');
    await page.evaluate(owned => {
      window.__stale = [];
      new MutationObserver(() => {
        const heading = document.querySelector('main h1')?.textContent ?? '';
        const own = owned[heading];
        if (!own) return;
        for (const row of document.querySelectorAll('main [role="grid"] [data-record-id]')) {
          if (!own.includes(row.dataset.recordId)) { window.__stale.push(heading); return; }
        }
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    }, owned);
    for (const index of [0, 1, 0]) {
      await forms[index].click();
      await page.getByRole('heading', { level: 1, name: names[index] }).waitFor();
      await page.waitForTimeout(300);
    }
    const stale = await page.evaluate(() => window.__stale);
    check(stale.length === 0, `no other form's submissions under a form's heading (${stale.join(', ') || 'none'})`);
    return results.join('\n');
  } finally {
    await ctx.close();
  }
}
