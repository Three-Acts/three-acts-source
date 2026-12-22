// Independent functional review (round 2), area 6: settings & SEO.
// Restores every value it touches (site settings twitter handle, one page's
// SEO) through the API at the end; redirect fixtures are prefixed /qa-review-.
// No publish or deploy request.
async page => {
  const env = Object.assign({ cms: 'http://localhost:5196', api: 'http://localhost:5195' }, page.cmsAuditEnv || {}, { tag: 'review' });
  const out = '/Users/Craig/Developer/Projects/three-acts/output/playwright/cms-audit-r2/review-functional';
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  const p = await ctx.newPage();
  const log = [];
  const pass = m => log.push(`PASS ${m}`), fail = m => log.push(`FAIL ${m}`), note = m => log.push(`NOTE ${m}`);
  const check = (ok, m) => (ok ? pass(m) : fail(m));
  const step = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: threw ${String(e.message || e).split('\n')[0]}`); await p.screenshot({ path: `${out}/${env.tag}-settings-error-${name}.png` }).catch(() => {}); } };
  const dialogs = [];
  p.on('dialog', d => { dialogs.push(d.type()); d.type() === 'beforeunload' ? d.accept() : d.dismiss(); });
  const stamp = Date.now();
  const col = id => `${env.api}/api/cms/collections/${id}/records`;
  let headers;
  const api = async (method, url, data) => (await p.request.fetch(url, { method, headers, data })).json();
  const restore = [];
  const createdRedirects = [];
  try {
    await p.goto(env.cms);
    await Promise.race([p.getByRole('textbox', { name: 'Email', exact: true }).waitFor().catch(() => {}), p.getByRole('button', { name: 'Publish site', exact: true }).waitFor().catch(() => {})]);
    if (await p.getByRole('textbox', { name: 'Email', exact: true }).isVisible()) {
      await p.getByRole('textbox', { name: 'Email', exact: true }).fill('qa-review@example.test');
      await p.getByRole('textbox', { name: 'Password', exact: true }).fill('qa');
      await p.getByRole('button', { name: 'Log in', exact: true }).click();
    }
    await p.getByRole('grid').first().waitFor();
    headers = { Authorization: `Bearer ${await p.evaluate(() => JSON.parse(localStorage.getItem('three-acts:cms-session:v1')).session.token)}` };
    const siteBefore = (await api('GET', `${col('site-settings')}?limit=5`)).data.records[0];
    restore.push(['site-settings', siteBefore]);

    // 1. Site settings: edit, Save, persist across remount; JSON-LD validation; guard.
    await step('site', async () => {
      await p.getByRole('navigation', { name: 'Site', exact: true }).getByRole('button', { name: 'Settings', exact: true }).click();
      const handle = p.getByRole('textbox', { name: 'Twitter handle', exact: true });
      await handle.waitFor();
      const save = p.getByRole('region', { name: 'Site settings' }).getByRole('button', { name: 'Save', exact: true });
      check(await save.isDisabled(), 'Save is disabled while clean');
      await handle.fill('@qa_review');
      check(await p.getByText('Unsaved', { exact: true }).count() >= 1 && await save.isEnabled(), 'editing shows Unsaved and enables Save');
      // JSON-LD: invalid blocks Save with the reason inline.
      const schema = p.getByRole('textbox', { name: 'Sitewide schema markup', exact: true });
      const schemaBefore = await schema.inputValue();
      await schema.fill('{"@context": "https://schema.org", "@type": ');
      await p.waitForTimeout(300);
      const invalidText = (await p.getByRole('region', { name: 'Site settings' }).innerText()).match(/[^\n]*(Invalid|JSON)[^\n]*/g);
      check(await schema.getAttribute('aria-invalid') === 'true' && await save.isDisabled(), `invalid JSON-LD marks the field and disables Save (${JSON.stringify(invalidText?.slice(0, 2))})`);
      await schema.fill('{"@type": "Organization", "name": "No context"}');
      await p.waitForTimeout(300);
      const missingCtx = (await p.getByRole('region', { name: 'Site settings' }).innerText()).match(/[^\n]*(context|schema\.org|Valid JSON-LD)[^\n]*/gi);
      note(`JSON-LD without @context: ${JSON.stringify(missingCtx?.slice(0, 3))}; Save enabled=${await save.isEnabled()}`);
      await schema.fill(schemaBefore);
      await p.waitForTimeout(300);
      check(await save.isEnabled(), 'restoring valid JSON-LD re-enables Save');
      // Guard: leave dirty → dialog.
      await p.getByRole('button', { name: 'CMS', exact: true }).click();
      const guard = p.getByRole('alertdialog');
      const guarded = await guard.waitFor({ timeout: 3000 }).then(() => true).catch(() => false);
      check(guarded, 'leaving dirty site settings asks first');
      if (guarded) await guard.getByRole('button', { name: 'Keep editing', exact: true }).click();
      check(await handle.inputValue() === '@qa_review', 'Cancel keeps the site edit');
      const isPut = r => r.url().includes('/collections/site-settings/records/') && r.request().method() === 'PUT';
      const [early] = await Promise.all([p.waitForResponse(isPut, { timeout: 2500 }).catch(() => null), p.keyboard.press('ControlOrMeta+s')]);
      note(`Cmd/Ctrl+S with focus outside the settings panel (after the guard dialog closed; focus on ${await p.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.slice(0, 20))}): saved=${Boolean(early)}`);
      let resp = early;
      if (!resp) {
        await handle.click();
        [resp] = await Promise.all([p.waitForResponse(isPut), p.keyboard.press('ControlOrMeta+s')]);
      }
      const body = JSON.parse(resp.request().postData());
      const saved = (await resp.json()).data;
      note(`Cmd/Ctrl+S on site settings sent publishStatus=${body.record.publishStatus}; saved status=${saved.publishStatus}`);
      await p.waitForTimeout(500);
      const pill = await p.getByRole('region', { name: 'Site settings' }).locator('header, [class*=PanelHeader]').first().innerText().catch(() => '');
      note(`site header after save: ${JSON.stringify(pill.replace(/\s+/g, ' '))}`);
      check(saved.values.twitterHandle === '@qa_review', 'site setting saved via Cmd/Ctrl+S');
      check(/Save/.test(pill) && !/Queue|Publish/.test(pill), 'site Save button label says Save (no mention that it queues for publishing)');
      await p.getByRole('button', { name: 'CMS', exact: true }).click();
      await p.getByRole('grid').first().waitFor();
      await p.getByRole('navigation', { name: 'Site', exact: true }).getByRole('button', { name: 'Settings', exact: true }).click();
      await handle.waitFor();
      check(await handle.inputValue() === '@qa_review', 'site setting persists across workspace remount');
      await p.screenshot({ path: `${out}/${env.tag}-settings-site.png` });
    });

    // 2. Redirects: add, edit, delete.
    await step('redirects', async () => {
      await p.getByRole('navigation', { name: 'Site settings sections' }).getByRole('button', { name: 'Redirects', exact: true }).click();
      await p.getByRole('region', { name: 'Redirects' }).waitFor();
      const newBtn = p.getByRole('button', { name: /^New redirect$/ });
      const [resp] = await Promise.all([p.waitForResponse(r => r.url().endsWith('/collections/redirect-rules/records') && r.request().method() === 'POST'), newBtn.click()]);
      const rr = (await resp.json()).data; createdRedirects.push(rr.id);
      const src = p.getByRole('textbox', { name: 'Source path', exact: true });
      await src.waitFor();
      await src.fill(`qa-review-old-${stamp}`);
      await p.getByRole('textbox', { name: 'Target URL', exact: true }).fill('/blog');
      await p.getByRole('combobox', { name: 'Status code', exact: true }).click();
      await p.getByRole('option', { name: '301 Permanent', exact: true }).click();
      await p.getByRole('button', { name: 'Save', exact: true }).click();
      await p.waitForTimeout(1200);
      let stored = (await api('GET', `${col('redirect-rules')}/${rr.id}`)).data;
      note(`stored redirect: ${JSON.stringify(stored.values)}`);
      check(String(stored.values.sourcePath).includes(`qa-review-old-${stamp}`) && stored.values.targetUrl === '/blog' && stored.values.statusCode === '301', 'redirect added (source, target, 301)');
      await p.getByRole('textbox', { name: 'Target URL', exact: true }).fill('/blog/new-home');
      await p.getByRole('button', { name: 'Save', exact: true }).click();
      await p.waitForTimeout(1200);
      stored = (await api('GET', `${col('redirect-rules')}/${rr.id}`)).data;
      check(stored.values.targetUrl === '/blog/new-home', 'redirect edited');
      // Duplicate source path → refused?
      const [resp2] = await Promise.all([p.waitForResponse(r => r.url().endsWith('/collections/redirect-rules/records') && r.request().method() === 'POST'), p.getByRole('button', { name: /^New redirect$/ }).click()]).catch(() => [null]);
      if (resp2) {
        const rr2 = (await resp2.json()).data; createdRedirects.push(rr2.id);
        await src.waitFor();
        await src.fill(`qa-review-old-${stamp}`);
        await p.getByRole('textbox', { name: 'Target URL', exact: true }).fill('/elsewhere');
        await p.getByRole('button', { name: 'Save', exact: true }).click();
        await p.waitForTimeout(1200);
        const msg = (await p.getByRole('alert').allInnerTexts()).join(' | ');
        note(`duplicate source path save: ${JSON.stringify(msg)}`);
        check(/unique|already/i.test(msg), 'a duplicate redirect source is refused with a message');
        await p.screenshot({ path: `${out}/${env.tag}-settings-redirect-dup.png` });
        // Leave without saving the dup: discard via guard.
      }
      // Delete the first redirect from the list.
      await p.getByRole('button', { name: 'Back to table', exact: true }).first().click().catch(() => {});
      const guard = p.getByRole('alertdialog');
      if (await guard.isVisible().catch(() => false)) await guard.getByRole('button', { name: 'Discard changes', exact: true }).click();
      const grid = p.getByRole('grid').first();
      await grid.waitFor();
      await grid.getByRole('row').filter({ hasText: `qa-review-old-${stamp}` }).first().click();
      await p.locator('footer').getByRole('button', { name: 'Delete', exact: true }).click();
      await p.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click();
      await p.waitForTimeout(1200);
      const gone = await p.request.get(`${col('redirect-rules')}/${rr.id}`, { headers });
      check(gone.status() === 404, `redirect deleted (GET ${gone.status()})`);
      await p.screenshot({ path: `${out}/${env.tag}-settings-redirects.png` });
    });

    // 3. Page settings: select, edit SEO, previews + fallbacks, JSON-LD, save, guard.
    let pageRec;
    await step('page', async () => {
      const pages = (await api('GET', `${col('page-settings')}?limit=100`)).data.records;
      const same = r => Object.keys({ ...r.values, ...r.liveValues }).every(k => (r.values[k] ?? '') === (r.liveValues?.[k] ?? ''));
      pageRec = pages.find(r => r.values.pageName === 'Licences' && r.publishStatus === 'published' && same(r)) || pages.find(r => r.publishStatus === 'published' && same(r));
      restore.push(['page-settings', pageRec]);
      await p.getByRole('button', { name: 'Page', exact: true }).click();
      await p.getByRole('button', { name: new RegExp(`^${pageRec.values.pageName}\\b`) }).first().click();
      const region = p.getByRole('region', { name: `${pageRec.values.pageName} settings` });
      await region.waitFor();
      const meta = region.getByRole('textbox', { name: 'Meta title', exact: true });
      const search = region.getByRole('figure', { name: 'Search result' });
      const social = region.getByRole('figure', { name: 'Social share' });
      // Fallbacks: clear meta title + og title + search title → page name with title template.
      await meta.fill('');
      await region.getByRole('textbox', { name: 'Open graph title', exact: true }).fill('');
      await region.getByRole('textbox', { name: 'Search title', exact: true }).fill('');
      await p.waitForTimeout(200);
      const sTxt = await search.innerText(); const soTxt = await social.innerText();
      note(`fallback previews: search=${JSON.stringify(sTxt.replace(/\s+/g, ' '))} social=${JSON.stringify(soTxt.replace(/\s+/g, ' '))}`);
      check(sTxt.includes(pageRec.values.pageName) && soTxt.includes(pageRec.values.pageName), 'empty titles fall back to the page name in both previews');
      check(await meta.getAttribute('placeholder') === pageRec.values.pageName, 'meta title placeholder shows the fallback');
      await meta.fill(`QA review SEO ${stamp}`);
      await region.getByRole('textbox', { name: 'Meta description', exact: true }).fill('QA review description for the search preview.');
      await p.waitForTimeout(200);
      check((await search.innerText()).includes(`QA review SEO ${stamp}`) && (await search.innerText()).includes('QA review description'), 'search preview reflects the new meta title and description');
      check((await social.innerText()).includes(`QA review SEO ${stamp}`), 'social preview falls back to the meta title');
      const counter = (await region.innerText()).match(/\d+ \/ 60 characters/);
      note(`meta title counter: ${counter?.[0]}`);
      // JSON-LD invalid → Save blocked with message.
      const ld = region.getByRole('textbox', { name: 'JSON-LD', exact: true });
      const ldBefore = await ld.inputValue();
      await ld.fill('{broken');
      await region.getByRole('button', { name: 'Save', exact: true }).click();
      await p.waitForTimeout(600);
      const toast = (await p.locator('[role=status], [role=alert], [data-sonner-toast]').allInnerTexts()).join(' | ');
      check(await ld.getAttribute('aria-invalid') === 'true' && /schema markup/i.test(toast), `invalid JSON-LD blocks Save with a reason (${JSON.stringify(toast.replace(/\s+/g, ' ').slice(0, 160))})`);
      check((await api('GET', `${col('page-settings')}/${pageRec.id}`)).data.values.metaTitle === pageRec.values.metaTitle, 'nothing saved while JSON-LD is invalid');
      await ld.fill(JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebPage', name: 'QA' }));
      await p.waitForTimeout(300);
      check(/Valid JSON-LD · 1 object/.test(await region.innerText()), 'valid JSON-LD is confirmed inline');
      // Guard: switch page while dirty.
      const other = p.getByRole('button', { name: /^About\b/ }).first();
      await other.click();
      const guard = p.getByRole('alertdialog');
      const guarded = await guard.waitFor({ timeout: 3000 }).then(() => true).catch(() => false);
      check(guarded, 'switching page with unsaved SEO asks first');
      if (guarded) await guard.getByRole('button', { name: 'Keep editing', exact: true }).click();
      check(await meta.inputValue() === `QA review SEO ${stamp}`, 'Cancel keeps the page edit');
      await p.reload();
      note(`browser reload with unsaved page SEO: beforeunload prompts=${dialogs.filter(d => d === 'beforeunload').length}`);
      if (await p.getByRole('grid').first().isVisible().catch(() => false)) {
        note('reload went through (dialog dismissed is treated as stay; if no dialog, edits were dropped)');
      }
      // Now re-do the edit and save.
      if (!(await meta.isVisible().catch(() => false))) {
        await p.getByRole('button', { name: 'Page', exact: true }).click();
        await p.getByRole('button', { name: new RegExp(`^${pageRec.values.pageName}\\b`) }).first().click();
        await region.waitFor();
      }
      await meta.fill(`QA review SEO ${stamp}`);
      await p.keyboard.press('ControlOrMeta+s');
      await p.waitForTimeout(1500);
      const saved = (await api('GET', `${col('page-settings')}/${pageRec.id}`)).data;
      check(saved.values.metaTitle === `QA review SEO ${stamp}`, 'page SEO saved with Cmd/Ctrl+S');
      note(`page status after saving a published page: ${saved.publishStatus}`);
      const headerText = (await region.innerText()).split('\n').slice(0, 6).join(' | ');
      note(`page header after save: ${JSON.stringify(headerText)}`);
      const actions = await region.getByRole('button').allInnerTexts();
      const canPublish = actions.some(a => /Queue|Publish/i.test(a)) || await region.getByRole('button', { name: 'More publish options' }).count();
      check(Boolean(canPublish), `after saving, the page editor offers a way to queue the change for publishing (buttons: ${actions.filter(a => a.trim()).slice(0, 8).join(', ')})`);
      const publicPage = (await (await p.request.get(`${env.api}/api/content/collections/page-settings/records?limit=500`)).json()).data.records.find(r => r.id === pageRec.id);
      note(`public page-settings still serves live meta title: ${JSON.stringify(publicPage?.values.metaTitle)}`);
      await p.getByRole('button', { name: 'Page', exact: true }).click().catch(() => {});
      const pageListLabel = await p.getByRole('button', { name: new RegExp(`^${pageRec.values.pageName}\\b`) }).first().innerText();
      note(`page list entry after save: ${JSON.stringify(pageListLabel.replace(/\s+/g, ' '))}`);
      await p.screenshot({ path: `${out}/${env.tag}-settings-page-saved.png` });
    });
    return { tag: env.tag, log, dialogs };
  } finally {
    // Restore: site settings values + status; the page back to its live version.
    for (const [c, before] of restore) {
      const cur = (await api('GET', `${col(c)}/${before.id}`).catch(() => ({}))).data;
      if (!cur) continue;
      const r = await api('PUT', `${col(c)}/${before.id}`, { expectedModifiedAt: cur.modifiedAt, record: { ...cur, publishStatus: before.publishStatus === 'published' ? 'draft' : before.publishStatus, values: { ...before.values } } });
      log.push(`RESTORE ${c}: ok=${r.ok} status=${r.data?.publishStatus} (was ${before.publishStatus})`);
    }
    for (const id of createdRedirects) await p.request.delete(`${col('redirect-rules')}/${id}`, { headers }).catch(() => {});
    await ctx.close();
  }
}
