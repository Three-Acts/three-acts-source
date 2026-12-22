// Round-2 contextual publish actions + revert-to-live (slice D), REST/file backend.
// - not_published → one primary "Queue to publish", plus version history
// - queued → Move to draft and Version history. Only versioned destinations offer Publish this item…
// - published & clean → no primary ("Live site is up to date"), menu: Unpublish
// - published → edit → autosaved draft: "Draft changes — live site unchanged",
//   the public API still serves the live values, Queue to publish + Unpublish
//   (and Revert to live version, in the same menu since b2ff1bd)
// - Revert to live version (confirm) restores every field — text, image JSON,
//   gallery, video/file JSON, numbers, booleans, rich text — and the status
//   returns to published.
// Uses a fixture article (deleted afterwards) and two seeded published records
// whose values are restored exactly by the revert under test (verified).
// No deploy or publish request is made.
async page => {
  const env = Object.assign({
    cms: 'http://localhost:5194',
    api: 'http://localhost:5195',
    tag: 'after',
    email: 'publish-actions@example.test',
    password: 'audit-local'
  }, globalThis.CMS_AUDIT_ENV || page.cmsAuditEnv || {});
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  page = await ctx.newPage();
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  // Evidence screenshots go under env.out (CMS_AUDIT_OUT) only; without it none are written.
  const shot = name => (env.out ? page.screenshot({ path: `${env.out}/${env.tag}-${name}.png` }) : undefined);
  const statusIs = label => page.waitForFunction(text => [...document.querySelectorAll('[role="status"]')].some(el => el.textContent === text), label, { timeout: 10000 });
  const header = () => page.locator('header').filter({ has: page.getByRole('button', { name: 'Back to table', exact: true }) });
  // The API's own comparison: missing, null and "" are the same empty value.
  const sameValues = (a, b) => Object.keys({ ...a, ...b }).every(key => (a[key] ?? '') === (b[key] ?? ''));
  const sameAsLive = record => sameValues(record.values, record.liveValues || {});
  // The live-site line is the status badge's screen-reader text (", Not on the live site")
  // and its tooltip since b2ff1bd, which dropped the visible line from the header.
  const liveState = text => header().getByText(`, ${text}`, { exact: true });
  // b2ff1bd also moved Revert to live version from that line into the publish menu.
  const revertToLive = async () => {
    await page.getByRole('button', { name: 'More actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Revert to live version', exact: true }).click();
  };
  const revertDialog = () => page.getByRole('alertdialog', { name: 'Revert to the live version?', exact: true });
  const menuItems = async () => {
    await page.getByRole('button', { name: 'More actions', exact: true }).click();
    await page.getByRole('menuitem').first().waitFor();
    const items = await page.getByRole('menuitem').allTextContents();
    await page.keyboard.press('Escape');
    await page.getByRole('menu').waitFor({ state: 'hidden' });
    return items;
  };
  page.on('dialog', dialog => dialog.type() === 'beforeunload' ? dialog.accept() : dialog.dismiss());
  const writes = [];
  // Publishing is POST /api/cms/publish and deploying is /api/deploy. The site shell's
  // reads of the publishing state (GET /api/cms/publishing since 1fac884, /api/deploy-status)
  // publish nothing, so only those two paths count.
  page.on('request', request => { if (/^\/api\/(cms\/publish|deploy)$/.test(new URL(request.url()).pathname)) writes.push(`${request.method()} ${request.url()}`); });
  const articles = `${env.api}/api/cms/collections/articles/records`;
  const products = `${env.api}/api/cms/collections/products/records`;
  let headers;
  const createdIds = [];
  // Seeded records this run drafts, so a failed run still puts them back (draft + values
  // equal to the live snapshot is resolved by the API to published, as Revert does).
  const seeded = [];
  const restoreSeeded = async (url, before) => {
    const now = (await (await page.request.get(`${url}/${before.id}`, { headers })).json()).data;
    if (sameValues(now.values, before.values) && now.publishStatus === before.publishStatus) return;
    const values = Object.fromEntries([...new Set([...Object.keys(now.values), ...Object.keys(before.values)])].map(key => [key, before.values[key] ?? null]));
    await page.request.put(`${url}/${before.id}`, { headers, data: { expectedModifiedAt: now.modifiedAt, record: { ...now, values, publishStatus: 'draft' } } });
  };
  try {
    ({ headers } = await env.signIn(page, { email: env.email, password: env.password }));
    await env.openCollection(page, 'Articles');
    const list = async url => (await (await page.request.get(url, { headers })).json()).data.records;
    const get = async (url, id) => (await (await page.request.get(`${url}/${id}`, { headers })).json()).data;

    // Fixture: a complete article copied from a published one, so queueing passes validation.
    const seedArticles = await list(articles);
    const template = seedArticles.find(record => record.publishStatus === 'published' && record.values.coverImage);
    const title = `Actions fixture ${Date.now()}`;
    const created = await (await page.request.post(articles, { headers, data: { values: { ...template.values, title, slug: `actions-fixture-${Date.now()}` } } })).json();
    if (!created.ok) throw new Error(JSON.stringify(created));
    createdIds.push(created.data.id);
    await page.reload();

    // not_published: a single primary action and version history.
    await page.getByRole('gridcell', { name: title, exact: true }).click();
    await page.getByRole('textbox', { name: 'Title', exact: true }).waitFor();
    check(await header().getByRole('button', { name: 'Queue to publish', exact: true }).count() === 1, 'not published: primary is Queue to publish');
    check(JSON.stringify(await menuItems()) === JSON.stringify(['Version history']), 'not published: version history remains available');
    check(await liveState('Not on the live site').count() === 1, 'not published: states it is not on the live site');
    await shot('actions-not-published');

    // A local file site can only publish the full queue. Its record menu must not promise a single-item publish.
    await header().getByRole('button', { name: 'Queue to publish', exact: true }).click();
    await liveState('Queued — goes live at the next publish').waitFor();
    check(await header().getByRole('button', { name: 'Queue to publish', exact: true }).count() === 0, 'queued: no Queue to publish (it would do nothing)');
    const localItems = await menuItems();
    check(JSON.stringify(localItems) === JSON.stringify(['Move to draft', 'Version history']), `queued on a local site: only return to draft and version history (${localItems})`);

    // Give the same saved record a versioned staging destination. Only the
    // hosting metadata is simulated. Reads and edits still use the file API.
    await env.stubPublishing(page, { production: false, versionedStaging: true });
    await Promise.all([page.waitForResponse('**/api/cms/publishing'), page.reload()]);
    await page.getByRole('gridcell', { name: title, exact: true }).click();
    await liveState('Queued — goes live at the next publish').waitFor();
    const queuedItems = await menuItems();
    check(JSON.stringify(queuedItems) === JSON.stringify(['Publish this item…', 'Move to draft', 'Version history']), `queued with a versioned destination: offer a single-item review (${queuedItems})`);
    await page.getByRole('button', { name: 'More actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Publish this item…', exact: true }).click();
    const review = page.getByRole('dialog', { name: 'Publish item', exact: true });
    await review.getByText(title, { exact: true }).waitFor({ timeout: 5000 });
    await review.getByRole('button', { name: 'Close publication options' }).click();
    await review.waitFor({ state: 'hidden' });
    check((await get(articles, created.data.id)).publishStatus === 'queued_to_publish', 'queued on the server');
    await shot('actions-queued');
    await page.getByRole('button', { name: 'More actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Move to draft', exact: true }).click();
    await header().getByRole('button', { name: 'Queue to publish', exact: true }).waitFor();
    check((await get(articles, created.data.id)).publishStatus === 'draft', 'Move back to draft returns it to draft');

    // published & clean: quiet, Unpublish in the menu.
    const target = seedArticles.find(record => record.publishStatus === 'published' && record.liveValues && record.values.title === 'Getting the most out of Field')
      ?? seedArticles.find(record => record.publishStatus === 'published' && record.liveValues && sameAsLive(record));
    const original = await get(articles, target.id);
    seeded.push([articles, original]);
    await page.getByRole('button', { name: target.values.title, exact: true }).click();
    await page.waitForFunction(text => [...document.querySelectorAll('input')].some(el => el.value === text), target.values.title);
    check(await header().getByRole('button', { name: 'Queue to publish', exact: true }).count() === 0, 'published & clean: no publish primary');
    check(await liveState('Live site is up to date').count() === 1, 'published & clean: quiet live state');
    check(JSON.stringify(await menuItems()) === JSON.stringify(['Unpublish', 'Version history']), 'published & clean: Unpublish lives in the menu');
    await shot('actions-published');

    // edit → autosaved draft; live site unchanged.
    const excerpt = page.getByRole('textbox', { name: 'Excerpt', exact: true });
    await excerpt.click(); await excerpt.press('End'); await excerpt.pressSequentially(' (draft edit)', { delay: 30 });
    // The cover's alt text box is "Alt text for <file name>" (atoms/image-card.tsx); the old
    // "Cover image" lookup matched nothing, so this edit was silently skipped. It is now required.
    const cover = JSON.parse(original.values.coverImage || '{}');
    const coverFile = cover.fileName || String(cover.src || '').split('/').pop();
    const alt = page.getByRole('textbox', { name: `Alt text for ${coverFile}`, exact: true });
    if (coverFile) await alt.fill('Draft alt text');
    await statusIs('Saved');
    await liveState('Draft changes — live site unchanged').waitFor();
    const drafted = await get(articles, target.id);
    check(drafted.publishStatus === 'draft' && !sameAsLive(drafted) && (!coverFile || String(drafted.values.coverImage).includes('Draft alt text')), 'autosaved edit makes it a draft on the server (excerpt and cover image alt text)');
    const publicRecord = (await (await page.request.get(`${env.api}/api/content/collections/articles/records`)).json()).data.records.find(record => record.id === target.id);
    check(publicRecord && publicRecord.values.excerpt === original.liveValues.excerpt, 'public content API still serves the live excerpt');
    check(await header().getByRole('button', { name: 'Queue to publish', exact: true }).count() === 1, 'draft with a live version: primary Queue to publish');
    const draftItems = await menuItems();
    check(JSON.stringify(draftItems) === JSON.stringify(['Publish this item…', 'Unpublish', 'Revert to live version', 'Version history']), `draft with a live version: Unpublish and Revert to live version in the menu (${draftItems})`);
    await shot('actions-draft-live-unchanged');

    // Revert to live version (confirm) → values equal live, status published.
    await revertToLive();
    await revertDialog().getByRole('button', { name: 'Cancel', exact: true }).click();
    await revertDialog().waitFor({ state: 'hidden' });
    check(!sameAsLive(await get(articles, target.id)), 'cancelled revert changes nothing');
    await revertToLive();
    await revertDialog().getByRole('button', { name: 'Revert to live', exact: true }).click();
    await liveState('Live site is up to date').waitFor();
    const reverted = await get(articles, target.id);
    check(reverted.publishStatus === 'published' && sameAsLive(reverted), 'revert restores every article field and returns to published');
    check(sameValues(reverted.values, original.values), 'seeded article values are back exactly as before the test');
    check(await excerpt.inputValue() === String(original.liveValues.excerpt), 'editor shows the live text after revert');

    // Gallery / video / file JSON / numbers / boolean / rich text: drafted through the API, reverted in the UI.
    const product = (await list(products)).find(record => record.publishStatus === 'published' && record.liveValues && sameAsLive(record) && String(record.values.images || '').startsWith('['));
    const productBefore = await get(products, product.id);
    seeded.push([products, productBefore]);
    const images = JSON.parse(productBefore.values.images);
    const draftValues = {
      ...productBefore.values,
      images: JSON.stringify([...images].reverse().map((image, index) => ({ ...image, alt: `Reordered ${index}` }))),
      price: Number(productBefore.values.price || 0) + 1,
      featured: !productBefore.values.featured,
      description: `${productBefore.values.description || ''}\n\n**Draft-only** paragraph.`,
      specSheet: JSON.stringify({ src: '/api/uploads/draft-spec.pdf', fileName: 'draft-spec.pdf', size: 10 }),
      productVideo: ''
    };
    const drafting = await (await page.request.put(`${products}/${product.id}`, { headers, data: { expectedModifiedAt: productBefore.modifiedAt, record: { ...productBefore, values: draftValues } } })).json();
    check(drafting.ok && drafting.data.publishStatus === 'draft', 'product drafted (gallery reordered, JSON/number/boolean/rich text changed)');
    await env.openCollection(page, 'Products');
    await page.getByRole('gridcell', { name: product.values.title, exact: true }).click();
    await liveState('Draft changes — live site unchanged').waitFor();
    await revertToLive();
    await revertDialog().getByRole('button', { name: 'Revert to live', exact: true }).click();
    await liveState('Live site is up to date').waitFor();
    const productAfter = await get(products, product.id);
    check(productAfter.publishStatus === 'published' && sameAsLive(productAfter), 'revert restores gallery, JSON, number, boolean and rich-text fields; status published');
    check(sameValues(productAfter.values, productBefore.values), 'seeded product values are back exactly as before the test');
    await shot('actions-revert-product');
    check(writes.length === 0, `no publish or deploy request was made${writes.length ? ` (${writes.join(', ')})` : ''}`);
    return { env: { cms: env.cms, api: env.api, tag: env.tag }, results, revertedArticle: target.values.title, revertedProduct: product.values.title };
  } finally {
    for (const [url, before] of seeded) if (headers) await restoreSeeded(url, before).catch(() => {});
    for (const id of createdIds) if (headers) await page.request.delete(`${articles}/${id}`, { headers }).catch(() => {});
    await ctx.close();
  }
}
