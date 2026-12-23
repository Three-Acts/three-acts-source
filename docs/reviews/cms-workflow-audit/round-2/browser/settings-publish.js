// Functional review F1 (P1), F12, F13 — settings screens publish like records.
// Page settings → a live page ("Licences"):
//   edit Meta title → the header says the live site is unchanged and offers Queue to publish →
//   Save keeps a draft (public route unchanged) → Queue to publish → queued.
//   Promotion: real `POST /api/cms/publish {collectionId:"page-settings"}` only when the
//   page-settings queue holds nothing but this page (then the public route must show the new
//   title, and the original is re-published); otherwise the promotion is not attempted (other
//   agents' queued pages are never promoted) and the script says so.
//   Restore: Move to draft → Revert to live version → original values, status published.
// Site settings: Save never queues (F12); ⌘S/Ctrl+S saves with focus outside the panel (F13);
// invalid JSON-LD blocks Save/Queue/⌘S with a visible reason and focuses the field (final review N6).
// The edited Twitter handle is restored and the status is left as found.
//
// Site shell: page settings live in the site's Pages section (dd89e90); the Twitter handle and
// the sitewide schema in Settings › Analytics & SEO (1fac884). Settings screens share the
// record header, whose live-site line is read beside the status badge (sighted users get it as
// the badge's tooltip) and whose Revert to live version sits in the publish options menu
// (b2ff1bd). Since ca94115 a blocked save says why in an error toast with Show field instead
// of a header button.
async page => {
  const env = Object.assign({
    cms: 'http://localhost:5194',
    api: 'http://localhost:5195',
    out: '/Users/Craig/Developer/Projects/three-acts/output/playwright/cms-audit-r2/d-composition',
    tag: 'after',
    email: 'settings-publish@example.test',
    password: 'audit-local'
  }, globalThis.CMS_AUDIT_ENV || page.cmsAuditEnv || {});
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  page = await ctx.newPage();
  const results = [];
  const notes = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  const statusIs = label => page.waitForFunction(text => [...document.querySelectorAll('[role="status"]')].some(el => el.textContent === text), label, { timeout: 10000 });
  // The header's live-site line (", Live site is up to date" beside the status badge).
  const liveLine = text => page.getByRole('main').getByText(text);
  // Toasts (env.toast explains why their parts are found with includeHidden).
  const toast = text => env.toast(page, text);
  page.on('dialog', dialog => dialog.type() === 'beforeunload' ? dialog.accept() : dialog.dismiss());
  // No deploy can ever be requested.
  await page.route('**/api/deploy', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'unavailable', message: 'Isolated audit' } }) }));
  const pagesBase = `${env.api}/api/cms/collections/page-settings/records`;
  const siteBase = `${env.api}/api/cms/collections/site-settings/records`;
  let headers;
  let pageOriginal = null;
  let siteOriginal = null;
  try {
    ({ headers } = await env.signIn(page, { email: env.email, password: env.password }));
    const pages = (await (await page.request.get(pagesBase, { headers })).json()).data.records;
    const target = pages.find(record => record.values.pageName === 'Licences' && record.publishStatus === 'published' && record.liveValues)
      ?? pages.find(record => record.publishStatus === 'published' && record.liveValues);
    pageOriginal = structuredClone(target);
    const publicPage = async () => (await (await page.request.get(`${env.api}/api/content/collections/page-settings/records`)).json()).data.records.find(record => record.id === target.id);
    const openTarget = async () => {
      await env.openSection(page, 'Pages');
      await page.getByRole('navigation', { name: 'Pages', exact: true }).getByRole('button', { name: target.values.pageName, exact: true }).click();
      await page.getByRole('region', { name: `${target.values.pageName} settings`, exact: true }).waitFor();
    };

    // --- Page settings (F1)
    await openTarget();
    const metaTitle = page.getByRole('textbox', { name: 'Meta title', exact: true });
    await metaTitle.waitFor();
    await liveLine('Live site is up to date').waitFor();
    check(await page.getByRole('button', { name: 'Queue to publish', exact: true }).count() === 0, 'a published, unchanged page offers no publish action');
    const menu = page.getByRole('button', { name: 'More actions', exact: true });
    await menu.click();
    await page.getByRole('menuitem', { name: 'Unpublish', exact: true }).waitFor();
    check(await page.getByRole('menuitem', { name: 'Unpublish', exact: true }).isVisible() &&
      await page.getByRole('menuitem', { name: 'Import page settings', exact: true }).isVisible(), 'page and publish actions share one menu');
    await page.keyboard.press('Escape');
    const newTitle = `${target.values.metaTitle} (r2 publish check)`;
    await metaTitle.fill(newTitle);
    await statusIs('Unsaved changes');
    check(await liveLine('Draft changes — live site unchanged').count() === 1, 'an edit says the live site is unchanged');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await statusIs('Saved');
    const drafted = (await (await page.request.get(`${pagesBase}/${target.id}`, { headers })).json()).data;
    check(drafted.publishStatus === 'draft' && drafted.values.metaTitle === newTitle, 'Save stores a draft (status draft, new title saved)');
    check((await publicPage())?.values.metaTitle === target.values.metaTitle, 'the public route still serves the live title');
    await page.screenshot({ path: `${env.out}/${env.tag}-settings-page-draft.png` });
    await page.getByRole('button', { name: 'Queue to publish', exact: true }).click();
    await liveLine(/Queued — /).waitFor();
    const queued = (await (await page.request.get(`${pagesBase}/${target.id}`, { headers })).json()).data;
    check(queued.publishStatus === 'queued_to_publish', 'Queue to publish queues the page (the missing path in F1)');
    await page.screenshot({ path: `${env.out}/${env.tag}-settings-page-queued.png` });

    const queue = (await (await page.request.get(pagesBase, { headers })).json()).data.records.filter(record => record.publishStatus === 'queued_to_publish');
    if (queue.length === 1 && queue[0].id === target.id) {
      const promoted = await (await page.request.post(`${env.api}/api/cms/publish`, { headers, data: { collectionId: 'page-settings' } })).json();
      check(promoted.ok, 'collection-scoped publish promoted the page');
      check((await publicPage())?.values.metaTitle === newTitle, 'the public route shows the new title after publishing');
      // Put the original back live: edit, queue, publish again (only this page is queued).
      await page.reload();
      await openTarget();
      await metaTitle.fill(target.values.metaTitle);
      await page.getByRole('button', { name: 'Queue to publish', exact: true }).click();
      await liveLine(/Queued — /).waitFor();
      await page.request.post(`${env.api}/api/cms/publish`, { headers, data: { collectionId: 'page-settings' } });
    } else {
      notes.push(`Promotion not attempted: the page-settings queue also holds ${queue.filter(record => record.id !== target.id).map(record => record.values.pageName).join(', ')} (another agent's state).`);
      // Restore: Move to draft, then Revert to live version (both in the publish options menu).
      await page.getByRole('button', { name: 'More actions', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Move to draft', exact: true }).click();
      await liveLine('Draft changes — live site unchanged').waitFor();
      check((await (await page.request.get(`${pagesBase}/${target.id}`, { headers })).json()).data.publishStatus === 'draft', 'Move to draft takes it out of the queue');
      await page.getByRole('button', { name: 'More actions', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Revert to live version', exact: true }).click();
      await page.getByRole('alertdialog', { name: 'Revert to the live version?', exact: true }).getByRole('button', { name: 'Revert to live', exact: true }).click();
      await liveLine('Live site is up to date').waitFor();
    }
    const restoredPage = (await (await page.request.get(`${pagesBase}/${target.id}`, { headers })).json()).data;
    check(restoredPage.publishStatus === 'published' && restoredPage.values.metaTitle === target.values.metaTitle, 'the page is back to its original values and status');
    pageOriginal = null;

    // --- Site settings: Save never queues (F12); ⌘S works with focus outside the panel (F13)
    const siteBefore = (await (await page.request.get(siteBase, { headers })).json()).data.records[0];
    siteOriginal = structuredClone(siteBefore);
    await env.openSection(page, 'Settings');
    await page.getByRole('navigation', { name: 'Settings sections', exact: true }).getByRole('button', { name: 'Analytics & SEO', exact: true }).click();
    const handle = page.getByRole('textbox', { name: 'Twitter handle', exact: true });
    await handle.waitFor();
    await handle.fill(`${siteBefore.values.twitterHandle ?? ''}x`);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await statusIs('Saved');
    const siteSaved = (await (await page.request.get(`${siteBase}/${siteBefore.id}`, { headers })).json()).data;
    check(siteSaved.publishStatus !== 'queued_to_publish', `Site settings Save does not queue (status ${siteSaved.publishStatus})`);
    await handle.fill(siteBefore.values.twitterHandle ?? '');
    // Focus outside the panel: the guard dialog on CMS, then Keep editing returns focus to the site navigation.
    await page.getByRole('navigation', { name: 'Site', exact: true }).getByRole('button', { name: 'CMS', exact: true }).click();
    const leaveGuard = page.getByRole('alertdialog', { name: 'Discard unsaved changes?', exact: true });
    await leaveGuard.getByRole('button', { name: 'Keep editing', exact: true }).click();
    await leaveGuard.waitFor({ state: 'detached' });
    const outside = await page.evaluate(() => document.activeElement !== document.body && !document.activeElement?.closest('section'));
    const saved = page.waitForResponse(response => response.url().includes('/collections/site-settings/records/') && response.request().method() === 'PUT');
    await page.keyboard.press('ControlOrMeta+s');
    await saved;
    await statusIs('Saved');
    check(outside, 'focus was outside the settings panel');
    const siteAfter = (await (await page.request.get(`${siteBase}/${siteBefore.id}`, { headers })).json()).data;
    check(siteAfter.values.twitterHandle === siteBefore.values.twitterHandle, '⌘S/Ctrl+S saved from outside the panel (handle restored)');
    check(siteAfter.publishStatus === siteBefore.publishStatus, `Site settings status left as found (${siteAfter.publishStatus})`);
    siteOriginal = null;

    // --- Final review N6: a blocked save says why and shows the field; never a silent no-op.
    const schema = page.getByRole('textbox', { name: 'Sitewide schema markup', exact: true });
    const schemaBefore = siteAfter.values.schemaMarkup ?? ""; // CodeMirror mounts only visible lines.
    const replaceSchema = async text => {
      await schema.focus();
      await page.keyboard.press('ControlOrMeta+a');
      if (text) await page.keyboard.insertText(text);
      else await page.keyboard.press('Backspace');
    };
    let puts = 0;
    const countPuts = request => { if (request.method() === 'PUT' && request.url().includes('/collections/site-settings/records/')) puts++; };
    page.on('request', countPuts);
    await replaceSchema('{ "@type": ');
    const schemaFocused = () => schema.evaluate(el => el === document.activeElement);
    await handle.focus();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    // The reason is an error toast with Show field (ca94115), not a header button.
    const blocked = toast('Fix the structured data before saving');
    await blocked.waitFor({ timeout: 5000 }).catch(() => {});
    check(await blocked.isVisible() && /Check these settings/.test(await blocked.innerText()), 'trying to save says what blocks saving (error toast)');
    await page.waitForTimeout(300);
    check(await schemaFocused(), 'Save with invalid JSON-LD moves focus to the structured data field');
    await handle.focus();
    await blocked.getByRole('button', { name: 'Show field', exact: true, includeHidden: true }).click();
    await page.waitForTimeout(300);
    check(await schemaFocused(), 'the toast’s Show field action goes back to the structured data field');
    await handle.focus();
    await page.keyboard.press('ControlOrMeta+s');
    await page.waitForTimeout(300);
    check(await schemaFocused(), '⌘S/Ctrl+S with invalid JSON-LD does the same');
    const queueButton = page.getByRole('button', { name: 'Queue to publish', exact: true });
    if (await queueButton.count()) {
      await handle.focus();
      await queueButton.click();
      await page.waitForTimeout(300);
      check(await schemaFocused(), 'Queue to publish with invalid JSON-LD does the same');
    }
    check(puts === 0, 'no save request was sent while the JSON-LD is invalid');
    page.off('request', countPuts);
    await replaceSchema(schemaBefore);
    await statusIs('Saved');
    await page.screenshot({ path: `${env.out}/${env.tag}-settings-site.png` });
    return { env: { cms: env.cms, api: env.api, tag: env.tag }, results, notes };
  } finally {
    // Safety net: restore anything a failed step left changed.
    if (headers && pageOriginal) {
      const current = (await (await page.request.get(`${pagesBase}/${pageOriginal.id}`, { headers })).json()).data;
      if (current && current.values.metaTitle !== pageOriginal.values.metaTitle) {
        await page.request.put(`${pagesBase}/${pageOriginal.id}`, { headers, data: { expectedModifiedAt: current.modifiedAt, record: { ...current, publishStatus: 'draft', values: { ...current.values, metaTitle: pageOriginal.values.metaTitle } } } });
      }
    }
    if (headers && siteOriginal) {
      const current = (await (await page.request.get(`${siteBase}/${siteOriginal.id}`, { headers })).json()).data;
      if (current && current.values.twitterHandle !== siteOriginal.values.twitterHandle) {
        await page.request.put(`${siteBase}/${siteOriginal.id}`, { headers, data: { expectedModifiedAt: current.modifiedAt, record: { ...current, publishStatus: siteOriginal.publishStatus === 'queued_to_publish' ? 'queued_to_publish' : 'draft', values: { ...current.values, twitterHandle: siteOriginal.values.twitterHandle } } } });
      }
    }
    await ctx.close();
  }
}
