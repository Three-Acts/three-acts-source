// While a publish runs, nothing opens the publish panel again (not the button, not an
// earlier failure's Retry), and asking says why. No deploy reaches a host.
async page => {
  const env = page.cmsAuditEnv;
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  let release;
  const held = new Promise(resolve => { release = resolve; });
  let deploys = 0;
  try {
    await env.stubPublishing(page, { production: false });
    // The first build is refused; the second is still running while we try again.
    await page.route(/\/api\/(cms\/publish|deploy)$/, async route => {
      deploys += 1;
      if (deploys > 1) await held;
      await route.fulfill({ status: 503, json: { ok: false, error: { code: 'unavailable', message: 'The host is not answering.' } } });
    });
    await env.signIn(page);
    const trigger = page.getByRole('button', { name: /^(Publish site|Publishing site)$/ });
    const panel = page.locator('[role="dialog"]:not([data-cms-toast])').filter({ hasText: /Staging/ });
    const publish = async () => {
      await trigger.click();
      await panel.getByRole('button', { name: /^(Publish|Rebuild)/, disabled: false }).last().click();
    };
    await publish();
    const retry = env.toast(page, 'Couldn’t update').getByRole('button', { name: /^(Try again|Retry rebuild)$/, includeHidden: true });
    await retry.waitFor({ state: 'attached' });
    await publish();
    await page.getByRole('button', { name: 'Publishing site', exact: true }).waitFor();
    await page.waitForTimeout(500);
    check(await page.getByRole('button', { name: 'Publishing site', exact: true }).evaluate(button => button === document.activeElement), 'focus stays on the Publish button while it runs');
    await trigger.click({ force: true });
    await page.waitForTimeout(500);
    check(await panel.count() === 0, 'the busy Publish button does not open the panel');
    await env.toast(page, 'Still publishing').first().waitFor({ state: 'attached' });
    check(true, 'it says publishing is still running');
    await retry.dispatchEvent('click');
    await page.waitForTimeout(500);
    check(await panel.count() === 0, "an earlier failure's Retry does not open it either");
    check(deploys === 2, 'nothing more was sent');
    release();
    return results.join('\n');
  } finally {
    release();
    await ctx.close();
  }
}
