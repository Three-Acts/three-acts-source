// Changed fields and their reset, against the real API: a field that differs
// from the live site has a blue label, and resetting it returns only that
// field to its live value. Resetting the last change publishes nothing: the
// item simply matches the site again and leaves the queue.
// Isolation: works on one fixture Article category, promoted with a
// collection-scoped publish and deleted afterwards. No deploy is requested.
async page => {
  const env = page.cmsAuditEnv ?? globalThis.CMS_AUDIT_ENV;
  const collectionId = 'article-categories';
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  page = await ctx.newPage();
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  const base = `${env.api}/api/cms/collections/${collectionId}/records`;
  let headers;
  let fixture;
  const stored = async () => (await (await page.request.get(`${base}/${fixture.id}`, { headers })).json()).data;
  const until = async (test, message) => {
    for (let attempt = 0; attempt < 50; attempt++) {
      if (test(await stored())) return check(true, message);
      await page.waitForTimeout(200);
    }
    throw new Error(`${message}: ${JSON.stringify(await stored())}`);
  };
  try {
    ({ headers } = await env.signIn(page, env));
    const stamp = Date.now();
    const live = { name: `Reset fixture ${stamp}`, slug: `reset-fixture-${stamp}`, description: 'Live description.' };
    const created = await (await page.request.post(base, { headers, data: { values: live } })).json();
    if (!created.ok) throw new Error(JSON.stringify(created));
    fixture = created.data;
    await page.request.post(`${env.api}/api/cms/collections/${collectionId}/status`, { headers, data: { recordIds: [fixture.id], publishStatus: 'queued_to_publish' } });
    const promoted = await (await page.request.post(`${env.api}/api/cms/publish`, { headers, data: { collectionId } })).json();
    if (!promoted.ok) throw new Error(JSON.stringify(promoted));

    await page.reload();
    await page.getByRole('button', { name: /^Article categories\s+\d+$/ }).click();
    await page.getByRole('gridcell', { name: live.name, exact: true }).click();
    const name = page.getByRole('textbox', { name: 'Name', exact: true });
    const description = page.getByRole('textbox', { name: 'Description', exact: true });
    const changed = (label) => page.locator('[data-field-reset]').filter({ hasText: new RegExp(`^${label}$`) });
    // A message on its way out is still on the page while it fades.
    const message = page.locator('[data-cms-toast]:not([data-ending-style])').filter({ hasText: 'Description reset' });
    await name.waitFor();
    check(await page.locator('[data-field-reset]').count() === 0, 'a published item has no changed fields');

    await name.fill(`${live.name} edited`);
    await description.fill('Draft description.');
    check(await changed('Name').count() === 1 && await changed('Description').count() === 1, 'edited fields are marked before they are saved');
    await until((record) => record.values.description === 'Draft description.' && record.publishStatus === 'draft', 'the edits save as a draft');

    // Keyboard: Enter on the label, Enter on Reset, and focus moves on to the field.
    await changed('Name').focus();
    await page.keyboard.press('Enter');
    await page.getByText('Resetting will revert to the live value.').waitFor();
    await page.keyboard.press('Enter');
    await until((record) => record.values.name === live.name && record.values.description === 'Draft description.' && record.publishStatus === 'draft', 'a reset returns only its own field');
    check(await name.evaluate((input) => document.activeElement === input), 'focus moves to the field after a keyboard reset');
    check(await page.getByText('1 other field still has changes.').count() > 0, 'the message counts what is left');

    await page.getByRole('button', { name: 'Queue to publish', exact: true }).click();
    await until((record) => record.publishStatus === 'queued_to_publish', 'the item is queued with one change');
    await changed('Description').click({ modifiers: ['Alt'] });
    await until((record) => record.values.description === live.description && record.publishStatus === 'published', 'resetting the last change takes the item out of the queue');
    check(await page.locator('[data-field-reset]').count() === 0, 'no field is marked once the item matches the site');

    await message.getByRole('button', { name: 'Undo', exact: true }).click();
    await until((record) => record.values.description === 'Draft description.' && record.publishStatus === 'queued_to_publish', 'Undo brings back the change and its place in the queue');
    check(await changed('Description').count() === 1, 'the undone field is marked again');
    await page.screenshot({ path: `${env.out}/${env.tag}-field-reset.png` });

    await changed('Description').click({ modifiers: ['Alt'] });
    await message.waitFor();
    await until((record) => record.publishStatus === 'published', 'a second reset saves');
    check(await message.count() === 1, 'the message stays after the reset saves');
    await description.fill('Written after the reset.');
    await message.waitFor({ state: 'detached' });
    check(true, 'the message and its Undo go once the field is written again');
    await until((record) => record.values.description === 'Written after the reset.' && record.publishStatus === 'draft', 'the newer text is kept, and not queued');

    // Only a reset leaves the queue: passing through the live text while typing does not.
    await page.getByRole('button', { name: 'Queue to publish', exact: true }).click();
    await until((record) => record.publishStatus === 'queued_to_publish', 'the item is queued again');
    await description.fill(live.description);
    await until((record) => record.values.description === live.description && record.publishStatus === 'queued_to_publish', 'typing back to the live text keeps the item queued');
    await description.fill('Finished typing.');
    await until((record) => record.values.description === 'Finished typing.' && record.publishStatus === 'queued_to_publish', 'and the finished text is still queued');

    // A change made again by hand is a draft, so undoing its reset gives a draft.
    await changed('Description').click({ modifiers: ['Alt'] });
    await until((record) => record.publishStatus === 'published', 'the reset leaves the queue');
    await description.fill('Finished typing.');
    await until((record) => record.values.description === 'Finished typing.' && record.publishStatus === 'draft', 'the same change made by hand is a draft');
    await changed('Description').click({ modifiers: ['Alt'] });
    await until((record) => record.publishStatus === 'published', 'and can be reset');
    await message.getByRole('button', { name: 'Undo', exact: true }).click();
    await until((record) => record.values.description === 'Finished typing.' && record.publishStatus === 'draft', 'Undo returns it to a draft, not to the queue');
    await page.waitForTimeout(1000);
    check((await stored()).publishStatus === 'draft', 'and it stays a draft');

    // Leaving right after Undo keeps the item in the queue.
    await page.getByRole('button', { name: 'Queue to publish', exact: true }).click();
    await until((record) => record.publishStatus === 'queued_to_publish', 'the draft is queued once more');
    await changed('Description').click({ modifiers: ['Alt'] });
    await until((record) => record.publishStatus === 'published', 'and reset');
    await message.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.getByRole('button', { name: 'Back to table', exact: true }).first().click();
    await until((record) => record.values.description === 'Finished typing.' && record.publishStatus === 'queued_to_publish', 'leaving right after Undo keeps the item queued');
    return { env: { cms: env.cms, api: env.api, tag: env.tag }, results };
  } finally {
    if (fixture && headers) await page.request.delete(`${base}/${fixture.id}`, { headers }).catch(() => {});
    await ctx.close();
  }
}
