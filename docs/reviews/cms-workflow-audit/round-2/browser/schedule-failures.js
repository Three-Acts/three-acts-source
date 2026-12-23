// A scheduled publish that failed is announced once, wherever the person is, and
// again until they close it. Closing it is the only thing that counts as seeing it.
// Isolation: the schedule replies are stubbed. Nothing is scheduled or stored.
async page => {
  const env = page.cmsAuditEnv;
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const results = [];
  const check = (condition, message) => { results.push(`${condition ? 'PASS' : 'FAIL'} ${message}`); };
  const failed = (id, title) => ({
    id, title, status: 'failed', itemCount: 1, target: 'production', reviewed: [],
    createdAt: '2026-12-01T00:00:00Z', scheduledAt: '2026-12-02T00:00:00Z', message: 'The content or destination changed. Review the items and schedule again.'
  });
  let schedules = [failed('one', 'First release')];
  try {
    await page.clock.install();
    await page.route('**/api/cms/schedules**', route => route.fulfill({ json: { ok: true, data: { schedules } } }));
    const notice = page.locator('[data-cms-toast]').filter({ hasText: /scheduled publish(es)? failed/ });
    const appears = text => notice.filter({ hasText: text }).waitFor({ state: 'attached', timeout: 8000 }).then(() => true, () => false);
    const minute = async () => { await page.clock.runFor(61000); await page.waitForTimeout(500); };
    await env.signIn(page, env);
    check(await appears('First release: The content or destination changed.'), 'a failed scheduled publish is announced with its reason');
    await minute();
    check(await notice.count() === 1, 'and not repeated while it shows');

    schedules = [failed('two', 'Second release'), ...schedules];
    await minute();
    check(await appears('2 scheduled publishes failed') && await notice.count() === 1, 'a second failure replaces it and counts both');
    await page.reload();
    check(await appears('2 scheduled publishes failed'), 'neither counts as seen until the notice is closed');

    await notice.getByRole('button', { name: 'Dismiss notification', includeHidden: true }).click({ force: true });
    await notice.waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
    await page.reload();
    await page.getByRole('navigation', { name: 'Site', exact: true }).waitFor();
    await minute();
    check(await notice.count() === 0, 'once closed it stays closed');

    schedules = [failed('three', 'Third release'), ...schedules];
    await minute();
    check(await appears('Third release'), 'a later failure is announced by itself');
    await notice.getByRole('button', { name: 'Open Publish', includeHidden: true }).click({ force: true });
    await page.clock.runFor(1000);
    check(await page.getByRole('dialog').filter({ hasNotText: 'scheduled publish failed' }).first().waitFor({ timeout: 8000 }).then(() => true, () => false), 'its button opens Publish');
  } finally {
    await ctx.close();
  }
  if (results.some(result => result.startsWith('FAIL'))) throw new Error(results.join('\n'));
  return results;
}
