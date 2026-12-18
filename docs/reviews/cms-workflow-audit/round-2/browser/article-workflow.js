// Round-2 integrated editorial workflow on the REST/file backend (orchestrator).
// New article → title/slug/excerpt → rich body via shortcuts, input rules,
// toolbar and Cmd/Ctrl+K link → unsafe link rejected → cover upload → author
// by name → tags as tokens → autosave → stored Markdown subset + computed
// reading time → reload → editor re-renders the formatting →
// Queue to publish → promote (API publishQueued for articles; no deploy) →
// public content route serves the formatted body.
// Promotes every queued article, so the suite runs it last. The fixture article
// itself is deleted at the end: the suite shares one store and has no
// orchestrator to restore the data directory (round 2 kept it for an Astro build).
async page => {
  const env = Object.assign({ cms: 'http://localhost:5194', api: 'http://localhost:5195', out: 'output/playwright/cms-audit-r2/orch' }, page.cmsAuditEnv || {});
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  const p = await ctx.newPage();
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(`FAIL ${message}`); results.push(`PASS ${message}`); };
  const stamp = Date.now();
  const slug = `formatting-workflow-${stamp}`;
  const title = `Formatting workflow ${stamp}`;
  const writes = [];
  p.on('request', request => { if (request.url().includes('/api/cms/') && request.method() === 'PUT') writes.push(Date.now()); });
  // New Article creates the record at once: remember it, so even a run that fails early cleans up.
  const createdIds = new Set();
  p.on('response', response => {
    if (response.request().method() === 'POST' && /\/api\/cms\/collections\/articles\/records$/.test(new URL(response.url()).pathname)) {
      response.json().then(body => { if (body?.data?.id) createdIds.add(body.data.id); }).catch(() => {});
    }
  });
  // Toasts (env.toast explains why their parts are found with includeHidden).
  const toast = text => env.toast(p, text);
  let headers;
  try {
    ({ headers } = await env.signIn(p, { email: 'workflow@example.test', password: 'local' }));
    await env.openCollection(p, 'Articles');
    const apiRecord = async id => (await (await p.request.get(`${env.api}/api/cms/collections/articles/records/${id}`, { headers })).json()).data;

    // 1. Create and fill the plain fields.
    await p.getByRole('button', { name: /^New Article$/ }).click();
    const titleBox = p.getByRole('textbox', { name: 'Title', exact: true });
    await titleBox.waitFor();
    await titleBox.fill(title);
    await p.getByRole('textbox', { name: 'Slug', exact: true }).fill(slug);
    await p.getByRole('textbox', { name: 'Excerpt', exact: true }).fill('An end-to-end check of formatted writing, autosave and publishing.');

    // 2. Rich body: shortcuts, input rules, toolbar and the link popover.
    const body = p.locator('[contenteditable="true"]').first();
    await body.click();
    await p.waitForTimeout(250);
    await p.keyboard.type('Intro with ');
    await p.keyboard.press('ControlOrMeta+b');
    await p.keyboard.type('bold words');
    await p.keyboard.press('ControlOrMeta+b');
    await p.keyboard.type(' and ');
    await p.keyboard.press('ControlOrMeta+i');
    await p.keyboard.type('emphasis');
    await p.keyboard.press('ControlOrMeta+i');
    await p.keyboard.type(' plus `inline code` and snake_case_names.');
    await p.keyboard.press('Enter');
    await p.keyboard.type('## Section heading');
    await p.keyboard.press('Enter');
    await p.keyboard.type('- first item');
    await p.keyboard.press('Enter');
    await p.keyboard.type('second item');
    await p.keyboard.press('Enter');
    await p.keyboard.press('Enter');
    await p.keyboard.type('> A quoted line');
    await p.keyboard.press('Enter');
    await p.keyboard.press('Enter');
    await p.keyboard.type('Read the docs');
    for (let index = 0; index < 'Read the docs'.length; index++) await p.keyboard.press('Shift+ArrowLeft');
    await p.keyboard.press('ControlOrMeta+k');
    const linkInput = p.getByPlaceholder('https://… or /shop/…');
    await linkInput.waitFor();
    await linkInput.fill('javascript:alert(1)');
    await linkInput.press('Enter');
    await p.getByRole('alert').filter({ hasText: /link|URL|address/i }).first().waitFor({ timeout: 3000 });
    check(await linkInput.isVisible(), 'unsafe javascript: link is rejected inline and the popover stays open');
    await linkInput.fill('https://threeacts.dev/docs');
    await linkInput.press('Enter');
    await p.waitForTimeout(300);
    check(await body.locator('a[href="https://threeacts.dev/docs"]').count() === 1, 'Cmd/Ctrl+K applies a safe link to the selection');
    check(await body.locator('strong').count() >= 1 && await body.locator('em').count() >= 1 && await body.locator('code').count() >= 1, 'bold, italic and inline code render in the editor');
    check(await body.locator('h2').count() === 1 && await body.locator('ul li').count() === 2 && await body.locator('blockquote').count() === 1, 'input rules create a heading, a two-item list and a quote');

    // 3. Cover image, author by name, tags as tokens.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#2a6"/></svg>`;
    const coverInput = p.locator('input[type="file"]').first();
    await coverInput.setInputFiles({ name: `cover-${stamp}.svg`, mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
    await p.getByText(`cover-${stamp}.svg`).first().waitFor({ timeout: 10000 });
    await p.getByRole('textbox', { name: `Alt text for cover-${stamp}.svg` }).fill('A green test cover');
    await p.getByRole('combobox', { name: 'Author', exact: true }).click();
    // Reference choices carry the record's status after the name (8d0359d).
    await p.getByRole('option', { name: /^Maya Rosenberg\b/ }).click();
    const tags = p.getByRole('textbox', { name: 'Tags', exact: true });
    await tags.click();
    await p.keyboard.type('editorial, Rich text');
    await p.keyboard.press('Enter');
    await p.keyboard.type('rich TEXT');
    await p.keyboard.press('Enter');
    check(await p.getByRole('button', { name: /^Remove tag /i }).count() === 2, 'tags become two tokens with case-insensitive dedupe');

    // 4. Autosave, then the stored value.
    await p.waitForFunction(() => [...document.querySelectorAll('[role="status"]')].some(el => /^Saved/.test(el.textContent || '')), null, { timeout: 15000 });
    await p.waitForTimeout(1500);
    const id = (await (await p.request.get(`${env.api}/api/cms/collections/articles/records`, { headers })).json()).data.records.find(record => record.values.slug === slug)?.id;
    check(Boolean(id), 'autosave persisted the new article without pressing Save');
    let stored = await apiRecord(id);
    const md = String(stored.values.body);
    check(md.includes('**bold words**') && md.includes('*emphasis*') && md.includes('`inline code`'), 'stored body uses **bold**, *italic* and `code`');
    check(md.includes('snake_case_names'), 'underscores stay literal (no italic)');
    check(md.includes('\n## Section heading\n') && md.includes('- first item\n- second item') && md.includes('> A quoted line'), 'stored body has the heading, list and quote blocks');
    check(md.includes('[Read the docs](https://threeacts.dev/docs)') && !md.includes('javascript:'), 'stored link is the safe one only');
    check(stored.values.tags === 'editorial, Rich text', `tags stored as comma-separated text (${stored.values.tags})`);
    check(stored.values.author === 'maya-rosenberg', 'author stored as the referenced slug');
    check(JSON.parse(String(stored.values.coverImage)).alt === 'A green test cover', 'cover upload stored with alt text');
    check(Number(stored.values.readingTime) === 1, 'reading time computed on save');
    check(stored.publishStatus === 'not_published', 'a new article is not on the site');
    await p.screenshot({ path: `${env.out}/20-workflow-editor.png` });

    // 5. Reload and reopen: formatting survives.
    await p.reload();
    await env.openCollection(p, 'Articles');
    await p.getByRole('gridcell', { name: title, exact: true }).click();
    await p.locator('[contenteditable="true"] h2').first().waitFor();
    const reopened = p.locator('[contenteditable="true"]').first();
    check(await reopened.locator('strong').count() >= 1 && await reopened.locator('a[href="https://threeacts.dev/docs"]').count() === 1 && await reopened.locator('blockquote').count() === 1, 'reload + reopen renders the stored formatting');
    check(await p.getByRole('textbox', { name: 'Title', exact: true }).inputValue() === title, 'reopened title matches');
    const table = p.getByRole('button', { name: 'Back to table', exact: true });

    // 6. The editor is always the form. The site toolbar owns Preview.
    check(await p.locator('#record-editor [role=tablist], #record-editor [role=tabpanel]').count() === 0, 'no view switch or hidden preview panel in the editor');
    check(await p.getByRole('button', { name: 'Preview', exact: true }).isVisible(), 'one Preview button in the site toolbar');
    check(await reopened.locator('ul li').count() === 2 && await reopened.locator('a', { hasText: 'Read the docs' }).count() === 1, 'the reopened editor keeps the list and link text');

    // 7. Queue, then promote (articles only; no deploy request).
    // Required "Published at" is still empty: queueing must be refused with field-level feedback.
    // The refusal is a persistent toast with Show field (7f20f4d), not a banner above the form.
    await p.getByRole('button', { name: 'Queue to publish', exact: true }).click();
    const refused = toast("Can't queue to publish yet");
    await refused.waitFor({ timeout: 10000 });
    const refusal = await refused.innerText();
    check(/Published at/.test(refusal) && /required|missing|needs/i.test(refusal) && (await apiRecord(id)).publishStatus === 'not_published', `queueing with a missing required field is refused with a message naming the field (${refusal.replace(/\s+/g, ' ').trim()})`);
    check(await p.getByText(/Published at/).filter({ hasText: /required|missing|needs/i }).count() >= 1, 'the field itself shows the error');
    const publishedAt = p.locator('input[type="datetime-local"]').first();
    await titleBox.focus();
    await refused.getByRole('button', { name: 'Show field', exact: true, includeHidden: true }).click();
    await p.waitForFunction(() => document.activeElement?.matches('input[type="datetime-local"]'), null, { timeout: 3000 }).catch(() => {});
    check(await publishedAt.evaluate(el => el === document.activeElement), 'the toast’s Show field action takes the editor to Published at');
    await p.screenshot({ path: `${env.out}/22-workflow-validation.png` });
    await publishedAt.fill('2026-11-06T09:00');
    await p.waitForTimeout(400);
    await p.getByRole('button', { name: 'Queue to publish', exact: true }).click();
    for (let attempt = 0; attempt < 40 && (stored = await apiRecord(id)).publishStatus !== 'queued_to_publish'; attempt++) await p.waitForTimeout(250);
    await p.getByRole('region', { name: `${title} editor`, exact: true }).getByText('Queued to publish', { exact: true }).filter({ visible: true }).first().waitFor();
    check(stored.publishStatus === 'queued_to_publish', 'Queue to publish sets the queued status');
    const promoted = await (await p.request.post(`${env.api}/api/cms/publish`, { headers, data: { collectionId: 'articles' } })).json();
    check(promoted.ok && promoted.data.published >= 1, 'publishQueued promoted the queued articles');
    const pub = await (await p.request.get(`${env.api}/api/content/collections/articles/records`)).json();
    const live = pub.data.records.find(record => record.values.slug === slug);
    check(Boolean(live) && String(live.values.body).includes('**bold words**'), 'public content route serves the formatted body');
    await table.click().catch(() => {});
    return { results: results.join('\n'), id, slug, saves: writes.length };
  } finally {
    // The fixture: the record New Article created, and anything saved under the fixture's slug.
    if (headers) {
      const records = (await (await p.request.get(`${env.api}/api/cms/collections/articles/records`, { headers })).json()).data?.records ?? [];
      for (const record of records.filter(item => createdIds.has(item.id) || item.values.slug === slug)) await p.request.delete(`${env.api}/api/cms/collections/articles/records/${record.id}`, { headers }).catch(() => {});
    }
    await ctx.close();
  }
}
