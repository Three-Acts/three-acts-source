// Interface review UX-01/UX-02 keyboard paths (slice D), REST/file backend.
// - Collection actions are ordinary Tab stops, Search first.
// - New Article → focus in Title; typing a title fills the slug (UX-04).
// - Back to table → that record's row is focused; Enter on a row → the editor heading is focused.
// - "Skip to editor" is the first Tab stop with a record open.
// - Status actions (refused and successful) keep focus in the editor, on the replacement control.
// - Delete (confirm) → focus on the neighbouring row, never <body>.
// Fixtures: one article created with New (deleted through the UI), one complete article via the API (deleted after).
async page => {
  const env = Object.assign({
    cms: 'http://localhost:5194',
    api: 'http://localhost:5195',
    out: '/Users/Craig/Developer/Projects/three-acts/output/playwright/cms-audit-r2/d-composition',
    tag: 'after',
    email: 'focus-review@example.test',
    password: 'audit-local'
  }, globalThis.CMS_AUDIT_ENV || page.cmsAuditEnv || {});
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  page = await ctx.newPage();
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  const active = () => page.evaluate(() => {
    const el = document.activeElement;
    const labelFor = el?.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent?.replace('*', '').trim() : null;
    return { tag: el?.tagName, name: el?.getAttribute('aria-label') || el?.textContent?.trim().slice(0, 40) || '', label: labelFor, recordId: el?.getAttribute('data-record-id'), heading: el?.hasAttribute('data-record-heading') ?? false, isBody: el === document.body, value: el?.value };
  });
  const statusIs = label => page.waitForFunction(text => [...document.querySelectorAll('[role="status"]')].some(el => el.textContent === text), label, { timeout: 10000 });
  page.on('dialog', dialog => dialog.type() === 'beforeunload' ? dialog.accept() : dialog.dismiss());
  const base = `${env.api}/api/cms/collections/articles/records`;
  let headers;
  const createdIds = [];
  try {
    ({ headers } = await env.signIn(page, { email: env.email, password: env.password }));
    await env.openCollection(page, 'Articles');

    // UX-02: Search, then each action, as ordinary Tab stops.
    // The order is Figma's browse order since f5dff7b ("Give the records toolbar one
    // browse order…"): Search, Filter & sort, Select, Import, Export view, New.
    await page.getByRole('group', { name: 'Articles actions', exact: true }).getByRole('searchbox').focus();
    const order = [];
    for (let index = 0; index < 5; index++) {
      await page.keyboard.press('Tab');
      order.push((await active()).name);
    }
    check(JSON.stringify(order) === JSON.stringify(['Filter & sort', 'Select', 'Import', 'Export view', 'New Article']), `collection actions are Tab stops after Search (${order.join(' → ')})`);

    // UX-01: New Article → Title focused; UX-04: the slug follows the title.
    await page.keyboard.press('Enter');
    const titleBox = page.getByRole('textbox', { name: 'Title', exact: true });
    await titleBox.waitFor();
    await page.waitForFunction(() => document.activeElement?.tagName === 'INPUT');
    check(await titleBox.evaluate(el => el === document.activeElement), 'New Article puts focus in Title');
    const title = `Focus fixture ${Date.now()}`;
    await page.keyboard.type(title, { delay: 5 });
    const slug = await page.getByRole('textbox', { name: 'Slug', exact: true }).inputValue();
    check(slug === title.toLowerCase().replace(/[^a-z0-9]+/g, '-'), `the slug is generated from the title (${slug})`);
    check(await page.getByText('Generated from the title — edit to override.', { exact: true }).count() === 1, 'the slug says it is generated');
    await statusIs('Saved');
    const newId = await page.evaluate(() => document.querySelector('code.break-all')?.textContent ?? null);
    if (newId) createdIds.push(newId);

    // Back to table → the record's row is focused.
    await page.getByRole('button', { name: 'Back to table', exact: true }).click();
    await page.getByRole('grid', { name: 'Articles table', exact: true }).waitFor();
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-record-id'));
    check((await active()).recordId === newId, 'Back to table focuses the row of the record just left');

    // Enter on the focused row → the editor heading is focused.
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-record-heading'));
    check((await active()).heading, 'opening a record from the table focuses its heading');

    // Skip to editor: first Tab stop with a record open.
    // It precedes the top bar: Shift+Tab from the first top-bar control reaches it, and it is visible when focused.
    await page.getByRole('banner').getByRole('button').first().focus();
    await page.keyboard.press('Shift+Tab');
    const skip = await active();
    const skipBox = await page.getByRole('link', { name: 'Skip to editor', exact: true }).boundingBox();
    check(skip.name === 'Skip to editor' && Boolean(skipBox && skipBox.width > 20 && skipBox.height > 10), 'Skip to editor is the first Tab stop and visible on focus');
    await page.keyboard.press('Enter');
    check((await active()).heading, 'Skip to editor moves focus to the editor heading');

    // A refused queue keeps focus on the control (not <body>).
    // Since 7f20f4d the refusal is a persistent error toast (with Show field) in the
    // Notifications region, not a banner above the form.
    await page.getByRole('button', { name: 'Queue to publish', exact: true }).focus();
    await page.keyboard.press('Enter');
    const refusal = env.toast(page, "Can't queue to publish yet");
    await refusal.waitFor();
    check(await env.toastButton(page, "Can't queue to publish yet", 'Show field').count() === 1, 'a refused queue shows an error toast with Show field');
    await page.waitForTimeout(200);
    const afterRefusal = await active();
    check(!afterRefusal.isBody, `a refused queue keeps focus in the editor (${afterRefusal.name})`);

    // Delete (confirm) → the neighbouring row is focused.
    // By keyboard, as the rest of this script: the refusal toast sits over the footer's
    // Delete button in the bottom-right corner, so a pointer click lands on the toast.
    await page.locator('footer').getByRole('button', { name: 'Delete', exact: true }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('grid', { name: 'Articles table', exact: true }).waitFor();
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-record-id'), null, { timeout: 5000 }).catch(() => {});
    const afterDelete = await active();
    check(!afterDelete.isBody && Boolean(afterDelete.recordId) && afterDelete.recordId !== newId, 'after Delete, focus is on a neighbouring row');
    if (newId) createdIds.splice(createdIds.indexOf(newId), 1);

    // A successful queue transfers focus to the persistent actions menu.
    const template = (await (await page.request.get(base, { headers })).json()).data.records.find(record => record.publishStatus === 'published' && record.values.coverImage);
    const fixtureTitle = `Focus queue ${Date.now()}`;
    const created = await (await page.request.post(base, { headers, data: { values: { ...template.values, title: fixtureTitle, slug: `focus-queue-${Date.now()}` } } })).json();
    createdIds.push(created.data.id);
    async function checkQueuedFocus(versioned) {
      await page.reload();
      await page.getByRole('gridcell', { name: fixtureTitle, exact: true }).click();
      const queue = page.locator('header').getByRole('button', { name: 'Queue to publish', exact: true });
      await queue.focus();
      await page.keyboard.press('Enter');
      await page.locator('header').getByText('Queued — goes live at the next publish').waitFor();
      const trigger = page.getByRole('button', { name: 'More actions', exact: true });
      await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'More actions');
      check(await trigger.evaluate(el => el === document.activeElement), 'after queueing, focus moves to the actions menu');
      await page.keyboard.press('Enter');
      const moveToDraft = page.getByRole('menuitem', { name: 'Move to draft', exact: true });
      const publish = page.getByRole('menuitem', { name: 'Publish this item…', exact: true });
      await moveToDraft.waitFor();
      await page.keyboard.press('Home');
      if (versioned) {
        check(await publish.evaluate(el => document.activeElement === el), 'the first keyboard action can publish just this item');
        await page.keyboard.press('ArrowDown');
      } else {
        check(await publish.count() === 0, 'a local file site only offers whole-queue publishing');
      }
      check(await moveToDraft.evaluate(el => document.activeElement === el),
        versioned ? 'Move to draft follows the individual publish action' : 'Move to draft is first for a local site');
      await page.keyboard.press('Enter');
      await queue.waitFor();
      await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'More actions');
      check(await trigger.evaluate(el => el === document.activeElement), 'after Move to draft, focus returns to the persistent menu trigger');
    }

    await checkQueuedFocus(false);
    // The file backend has no versioned destination. Simulate only the hosting
    // metadata for a second pass. All record and status writes still use the API.
    await env.stubPublishing(page, { production: false, versionedStaging: true });
    await checkQueuedFocus(true);
    await page.screenshot({ path: `${env.out}/${env.tag}-focus.png` });
    return { env: { cms: env.cms, api: env.api, tag: env.tag }, results };
  } finally {
    for (const id of createdIds) if (headers) await page.request.delete(`${base}/${id}`, { headers }).catch(() => {});
    await ctx.close();
  }
}
