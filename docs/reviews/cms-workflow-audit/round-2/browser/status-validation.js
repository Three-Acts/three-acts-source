// Round-2 slice D: a refused status change is not a save failure.
// Repro from integration E2E: an article with every required field except
// "Published at" autosaves fine; "Queue to publish" is refused by the API.
// Expected: the save state keeps saying "Saved"; a separate, dismissible
// error toast (an inline banner before 7f20f4d) says "Can't queue to publish
// yet" with the reason "Published at is required." and offers
// "Show field" (scrolls to and focuses the control);
// the field shows the message inline until edited; nothing retries on its
// own; filling the field and queueing again succeeds.
// The fixture article is created through the API and deleted afterwards.
async page => {
  const env = Object.assign({
    cms: 'http://localhost:5194',
    api: 'http://localhost:5195',
    tag: 'after',
    email: 'status-validation@example.test',
    password: 'audit-local'
  }, globalThis.CMS_AUDIT_ENV || page.cmsAuditEnv || {});
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  page = await ctx.newPage();
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  // Evidence screenshots go under env.out (CMS_AUDIT_OUT) only; without it none are written.
  const shot = name => (env.out ? page.screenshot({ path: `${env.out}/${env.tag}-${name}.png` }) : undefined);
  const statusTexts = () => page.evaluate(() => [...document.querySelectorAll('[role="status"]')].map(el => el.textContent));
  const statusIs = label => page.waitForFunction(text => [...document.querySelectorAll('[role="status"]')].some(el => el.textContent === text), label, { timeout: 10000 });
  const base = `${env.api}/api/cms/collections/articles/records`;
  const header = () => page.locator('header').filter({ has: page.getByRole('button', { name: 'Back to table', exact: true }) });
  // Refusals and save issues are persistent toasts in the Notifications region,
  // not inline banners (7f20f4d). The toast is announced through a role=alert copy (title, then reason).
  const toast = title => env.toast(page, { title });
  const toastButton = (title, name) => env.toastButton(page, { title }, name);
  const toastParts = locator => locator.evaluate(el => ({ title: el.querySelector('h2')?.textContent ?? '', reason: document.getElementById(el.getAttribute('aria-describedby'))?.textContent ?? '' }));
  const gone = locator => locator.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  // The live-site line is the status badge's screen-reader text (and its tooltip) since b2ff1bd.
  const liveState = text => header().getByText(`, ${text}`, { exact: true });
  page.on('dialog', dialog => dialog.type() === 'beforeunload' ? dialog.accept() : dialog.dismiss());
  let headers;
  let fixtureId;
  const queueAttempts = [];
  try {
    ({ headers } = await env.signIn(page, { email: env.email, password: env.password }));
    await env.openCollection(page, 'Articles');
    const records = (await (await page.request.get(base, { headers })).json()).data.records;
    const template = records.find(record => record.publishStatus === 'published' && record.values.coverImage && record.values.author);
    const title = `Validation fixture ${Date.now()}`;
    const created = await (await page.request.post(base, { headers, data: { values: { ...template.values, title, slug: `validation-fixture-${Date.now()}`, publishedAt: '' } } })).json();
    if (!created.ok) throw new Error(JSON.stringify(created));
    fixtureId = created.data.id;
    page.on('request', request => {
      if (request.method() === 'PUT' && new URL(request.url()).pathname === `/api/cms/collections/articles/records/${fixtureId}` && (request.postData() || '').includes('"publishStatus":"queued_to_publish"')) queueAttempts.push(Date.now());
    });
    await page.reload();
    await page.getByRole('gridcell', { name: title, exact: true }).click();
    const excerpt = page.getByRole('textbox', { name: 'Excerpt', exact: true });
    await excerpt.waitFor();

    // Type, then queue straight away: the pending edit must be saved even though the queue is refused.
    await excerpt.click(); await excerpt.press('End'); await excerpt.pressSequentially(' Edited before queueing.', { delay: 20 });
    await header().getByRole('button', { name: 'Queue to publish', exact: true }).click();
    const refusalTitle = "Can't queue to publish yet";
    const alert = toast(refusalTitle);
    await alert.waitFor();
    const refusal = await toastParts(alert);
    const announced = await page.getByRole('alert').filter({ hasText: refusalTitle }).innerText();
    check(refusal.title === refusalTitle && refusal.reason.startsWith('Published at is required.') && announced.includes('Published at is required.'), `toast states what did not happen and why, announced as an alert (${refusal.title} — ${refusal.reason})`);
    await statusIs('Saved');
    const texts = await statusTexts();
    check(!texts.some(text => /Couldn.t save|not saved/i.test(text)), `save state keeps saying Saved (${texts.filter(Boolean).join(' | ')})`);
    check(!(await alert.innerText()).includes('retried'), 'toast does not promise an automatic retry');
    const server = (await (await page.request.get(`${base}/${fixtureId}`, { headers })).json()).data;
    check(server.values.excerpt.endsWith(' Edited before queueing.') && server.publishStatus !== 'queued_to_publish', 'the edit was saved; the record was not queued');
    const inline = page.locator('[data-field-error]');
    check(await inline.count() === 1 && (await inline.innerText()) === 'Published at is required.', 'the field shows the reason inline');
    const publishedAt = page.getByRole('textbox', { name: 'Published at', exact: true }).or(page.getByLabel('Published at', { exact: true }));
    check(await publishedAt.first().getAttribute('aria-invalid') === 'true', 'the control is marked invalid for assistive tech');
    await shot('status-refused');

    // Show field scrolls the editor to the first invalid control and focuses it.
    await toastButton(refusalTitle, 'Show field').click();
    await page.waitForFunction(() => [...document.querySelectorAll('[data-field-error]')].some(error => error.parentElement.contains(document.activeElement)));
    const focused = await page.evaluate(() => {
      const el = document.activeElement;
      const rect = el.getBoundingClientRect();
      return { tag: el.tagName, type: el.getAttribute('type'), inView: rect.top >= 0 && rect.bottom <= innerHeight };
    });
    check(focused.inView && /INPUT|TEXTAREA/.test(focused.tag), `Show field focuses the Published at control (${focused.tag} ${focused.type}, in view)`);
    await shot('status-show-field');

    // Nothing retries the status change on its own.
    const attemptsSoFar = queueAttempts.length;
    await page.waitForTimeout(3000);
    check(queueAttempts.length === attemptsSoFar, `no automatic retry of the status change (${queueAttempts.length} queue attempt)`);

    // Dismiss clears the toast (and the inline marker); a new attempt brings both back.
    await toastButton(refusalTitle, 'Dismiss notification').click();
    await gone(alert);
    check(await alert.count() === 0 && await page.getByRole('alert').filter({ hasText: refusalTitle }).count() === 0 && await page.locator('[data-field-error]').count() === 0, 'the toast can be dismissed');
    await header().getByRole('button', { name: 'Queue to publish', exact: true }).click();
    await alert.waitFor({ timeout: 10000 }).catch(() => {});
    const again = { toasts: await alert.count(), fieldErrors: await page.locator('[data-field-error]').count(), queueAttempts: queueAttempts.length };
    check(again.toasts === 1 && again.fieldErrors === 1, `a new refused attempt shows the toast and inline error again (${JSON.stringify(again)})`);

    // Fill the field: the inline error and the toast clear; queueing again succeeds.
    await toastButton(refusalTitle, 'Show field').click();
    await page.waitForFunction(() => [...document.querySelectorAll('[data-field-error]')].some(error => error.parentElement.contains(document.activeElement)));
    await page.locator(':focus').fill('2026-11-06T10:00');
    await page.waitForFunction(() => !document.querySelector('[data-field-error]'));
    // UX-11: once every named field has changed, the toast goes too (no stale error).
    await gone(alert);
    check(await alert.count() === 0, 'fixing the named field clears its inline error and the toast');
    await statusIs('Saved');
    await header().getByRole('button', { name: 'Queue to publish', exact: true }).click();
    await liveState('Queued — goes live at the next publish').waitFor();
    check(await alert.count() === 0 && await page.getByRole('alert').filter({ hasText: refusalTitle }).count() === 0, 'no refusal toast after a successful queue');
    const queued = (await (await page.request.get(`${base}/${fixtureId}`, { headers })).json()).data;
    check(queued.publishStatus === 'queued_to_publish' && Boolean(queued.values.publishedAt), 'filled field + Queue to publish queues the record');
    await shot('status-queued');

    // Functional review F3: a duplicate slug during autosave is a field error — not a retried failure — and clears when undone.
    const slugBox = page.getByRole('textbox', { name: 'Slug', exact: true });
    const ownSlug = await slugBox.inputValue();
    await slugBox.fill(template.values.slug);
    await statusIs('Not saved');
    const saveAlert = toast('Not saved');
    await saveAlert.waitFor();
    const saveAlertText = await saveAlert.innerText();
    check(!/retried/i.test(saveAlertText) && await toastButton('Not saved', 'Retry').count() === 0 && await page.getByRole('button', { name: 'Retry', exact: true }).count() === 0, 'a duplicate slug promises no retry and offers no Retry');
    check(await page.locator('[data-field-error]').filter({ hasText: /unique|already/i }).count() === 1 && await slugBox.getAttribute('aria-invalid') === 'true', 'the slug field shows the error inline and is marked invalid');
    await shot('status-duplicate-slug');
    await slugBox.fill(ownSlug);
    await statusIs('Saved');
    await page.waitForTimeout(300);
    await gone(saveAlert);
    check(await saveAlert.count() === 0 && await page.locator('[data-field-error]').count() === 0, 'putting the saved slug back clears the stale error');
    return { env: { cms: env.cms, api: env.api, tag: env.tag }, results };
  } finally {
    if (fixtureId && headers) await page.request.delete(`${base}/${fixtureId}`, { headers }).catch(() => {});
    await ctx.close();
  }
}
