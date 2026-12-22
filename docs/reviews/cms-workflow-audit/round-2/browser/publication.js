// Exercise real queue review and promotion against disposable file data. Simulate
// both hosting projects inside the browser. Only the fixture's collection can
// be promoted, and only after a successful simulated staging build.
async page => {
  const env = globalThis.CMS_AUDIT_ENV || page.cmsAuditEnv;
  const collectionId = 'article-categories';
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  page = await ctx.newPage();
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  const errors = [];
  page.on('console', message => { if (message.type() === 'error' && !/503|Failed to load resource/.test(message.text())) errors.push(message.text()); });
  page.on('dialog', dialog => dialog.type() === 'beforeunload' ? dialog.accept() : dialog.dismiss());
  let headers;
  let fixture;
  const base = `${env.api}/api/cms/collections/${collectionId}/records`;
  const stored = async () => (await (await page.request.get(`${base}/${fixture.id}`, { headers })).json()).data;
  const published = [];
  const deployed = [];
  let stagedQueue;
  let stagedStatus;
  await env.stubPublishing(page);
  await page.route('**/api/cms/publish', route => {
    const { target, reviewed } = route.request().postDataJSON();
    published.push(target);
    if (target === 'staging') {
      stagedQueue = reviewed;
      return route.fulfill({ json: { ok: true, data: { published: reviewed.length, revision: 'staging-v1' } } });
    }
    if (target !== 'production' || JSON.stringify(reviewed) !== JSON.stringify(stagedQueue)) return route.abort();
    // File-mode CI has no Vercel project. Use its collection-scoped path,
    // checking the version so an unrelated queued item cannot be promoted.
    const item = reviewed.find(row => row.id === fixture.id && row.collectionId === collectionId);
    return item ? route.continue({ postData: JSON.stringify({ collectionId, reviewed: [item] }) }) : route.abort();
  });
  await page.route('**/api/deploy', route => {
    const { target, revision } = route.request().postDataJSON();
    deployed.push(target);
    if (target === 'staging' && revision === 'staging-v1') {
      return route.fulfill({ json: { ok: true, data: { triggered: true, state: 'pending', triggeredAt: new Date().toISOString(), revision } } });
    }
    if (target === 'production' && deployed.length === 2) {
      return route.fulfill({ json: { ok: true, data: { triggered: true, state: 'pending', triggeredAt: new Date().toISOString(), revision: 'production-v1' } } });
    }
    return route.fulfill({ status: 503, json: { ok: false, error: { code: 'unavailable', message: 'Isolated test' } } });
  });
  await page.route('**/api/deploy-status?*', async route => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get('target') === 'production' && params.get('revision') === 'production-v1') {
      return route.fulfill({ json: { ok: true, data: { state: 'ERROR', id: 'dpl_production' } } });
    }
    if (params.get('target') !== 'staging' || params.get('revision') !== 'staging-v1') return route.abort();
    stagedStatus = (await stored()).publishStatus;
    await route.fulfill({ json: { ok: true, data: { state: 'READY', id: 'dpl_staging' } } });
  });

  try {
    ({ headers } = await env.signIn(page, { email: 'publishing.audit@example.test' }));
    const publish = page.getByRole('button', { name: 'Publish site', exact: true });
    const review = page.getByRole('dialog', { name: 'Publish site', exact: true });
    const confirm = review.getByRole('button', { name: 'Publish', exact: true });
    const queuedChanges = review.getByRole('button', { name: /^Queued changes/ });
    const count = async () => {
      await queuedChanges.or(review.getByText(/^No queued changes/)).waitFor();
      if (!await queuedChanges.count()) return 0;
      return Number((await queuedChanges.getAttribute('aria-label')).match(/\d+/)[0]);
    };

    const name = `Publication fixture ${Date.now()}`;
    const created = await (await page.request.post(base, { headers, data: { values: { name, slug: `publication-fixture-${Date.now()}`, description: 'Publication fixture.' } } })).json();
    if (!created.ok) throw new Error(JSON.stringify(created));
    fixture = created.data;
    const queued = await (await page.request.post(`${env.api}/api/cms/collections/${collectionId}/status`, { headers, data: { recordIds: [fixture.id], publishStatus: 'queued_to_publish' } })).json();
    if (!queued.ok) throw new Error(JSON.stringify(queued));
    await publish.click();
    const initialCount = await count();
    check(initialCount > 0 && await queuedChanges.getAttribute('aria-expanded') === 'false', 'changes start collapsed with a count');
    await queuedChanges.click();
    const row = review.getByRole('button', { name: new RegExp('^' + name) });
    check((await row.innerText()).includes('CMS · Article categories'), 'the fixture row shows its collection');
    await page.screenshot({ path: `${env.out}/${env.tag}-publish-review.png` });
    await review.getByRole('button', { name: 'Cancel' }).click();
    await review.waitFor({ state: 'hidden' });
    check(!published.length && (await stored()).publishStatus === 'queued_to_publish', 'Cancel leaves the queue unchanged');

    await publish.click();
    check(await count() === initialCount, 'the same queue reopens');
    const staging = review.getByRole('checkbox', { name: 'Staging' });
    const production = review.getByRole('checkbox', { name: 'Production' });
    check(await staging.isChecked() && !await production.isChecked(), 'only staging is preselected');
    check(await review.getByRole('link').count() === 2, 'both website addresses have links');
    await staging.uncheck();
    check(await confirm.isDisabled(), 'choosing neither destination disables Publish');
    await production.check();
    await staging.check();
    await confirm.click();
    const retryAction = env.toastButton(page, /Production/i, 'Retry rebuild');
    await retryAction.waitFor();
    check(stagedStatus === 'queued_to_publish', 'a successful staging build leaves the item queued');
    check(published.join(',') === 'staging,production' && deployed.join(',') === 'staging,production', 'the selected targets publish and deploy in order');
    const promoted = await stored();
    check(promoted.publishStatus === 'published' && promoted.liveValues?.name === name, 'production promoted the fixture before the simulated rebuild failure');
    await page.screenshot({ path: `${env.out}/${env.tag}-publish-failure-retry.png` });
    const reviewCount = async () => {
      await publish.click();
      const n = await count();
      await review.getByRole('button', { name: 'Cancel' }).click();
      await review.waitFor({ state: 'hidden' });
      return n;
    };
    check(await reviewCount() === initialCount - 1, 'the review counts the promoted fixture out');

    // Requeue the fixture from its editor. A retry must not promote the edit.
    const grid = await env.openCollection(page, 'Article categories');
    await grid.getByRole('gridcell', { name, exact: true }).click();
    await page.getByRole('textbox', { name: 'Description', exact: true }).fill('Edited after promotion.');
    await page.getByRole('button', { name: 'Queue to publish', exact: true }).click();
    await page.getByRole('main').getByText(/Queued — /).waitFor();
    check(await reviewCount() === initialCount, 'requeueing the edit restores the original count');
    await retryAction.click();
    const retryReview = page.getByRole('dialog', { name: 'Rebuild site', exact: true });
    check(await retryReview.getByRole('checkbox', { name: 'Production' }).isChecked() &&
      !await retryReview.getByRole('checkbox', { name: 'Staging' }).isChecked(), 'retry preselects only the failed destination');
    const [retry] = await Promise.all([page.waitForResponse('**/api/deploy'), retryReview.getByRole('button', { name: 'Rebuild', exact: true }).click()]);
    check(retry.status() === 503 && deployed.join(',') === 'staging,production,production', 'the retry targets the failed build');
    await env.toastButton(page, /Production/i, 'Check status').waitFor();
    check(deployed.length === 3, 'an inconclusive response offers a status check without another build');
    const stillQueued = await stored();
    check(published.length === 2 && stillQueued.publishStatus === 'queued_to_publish' && stillQueued.values.description === 'Edited after promotion.' &&
      stillQueued.liveValues?.description === 'Publication fixture.', 'retry leaves the requeued edit and previous live snapshot intact');
    check(errors.length === 0, `no application console errors${errors.length ? ': ' + errors.join('; ') : ''}`);
    return { results };
  } finally {
    if (fixture && headers) await page.request.delete(`${base}/${fixture.id}`, { headers }).catch(() => {});
    await ctx.close();
  }
}
