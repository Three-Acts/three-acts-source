// Round-3 functional review (copied from final-import-export.js, fixtures renamed; mapping/reference step added), area 5.
// Downloads go to the review output folder. Imported fixtures are "QA r3
// import" and deleted at the end. No publish or deploy request.
async page => {
  const env = Object.assign({ cms: 'http://localhost:5196', api: 'http://localhost:5195', tag: 'r3' }, page.cmsAuditEnv || {});
  const out = env.out || '/Users/Craig/Developer/Projects/three-acts/output/playwright/cms-audit-r2/review-functional-r3';
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  const p = await ctx.newPage();
  await p.route('**/api/deploy**', r => r.abort());
  const log = [];
  const pass = m => log.push(`PASS ${m}`), fail = m => log.push(`FAIL ${m}`), note = m => log.push(`NOTE ${m}`);
  const check = (ok, m) => (ok ? pass(m) : fail(m));
  const step = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: threw ${String(e.message || e).split('\n')[0]}`); await p.screenshot({ path: `${out}/${env.tag}-io-error-${name}.png` }).catch(() => {}); } };
  const stamp = Date.now();
  const col = id => `${env.api}/api/cms/collections/${id}/records`;
  let headers;
  const api = async (method, url, data) => (await p.request.fetch(url, { method, headers, data })).json();
  const all = async c => (await api('GET', `${col(c)}?limit=1000`)).data.records;
  const parseCsv = text => {
    const rows = []; let row = []; let cell = ''; let q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.length > 1);
  };
  const toObjects = rows => rows.slice(1).map(r => Object.fromEntries(rows[0].map((h, i) => [h, r[i]])));
  const download = async click => {
    const [d] = await Promise.all([p.waitForEvent('download'), click()]);
    const path = `${out}/${env.tag}-${d.suggestedFilename()}`;
    await d.saveAs(path);
    const text = (await (await d.createReadStream()).toArray().then(chunks => Buffer.concat(chunks).toString('utf8'))).replace(/^﻿/, '');
    return { name: d.suggestedFilename(), text };
  };
  const dlg = () => p.getByRole('dialog', { name: /^Import into/ });
  const openImport = async () => { await p.getByRole('button', { name: 'Import', exact: true }).click(); await dlg().waitFor(); };
  const loadCsv = async (name, csv) => { await p.getByLabel('Choose CSV file', { exact: true }).setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(csv) }); await p.waitForTimeout(600); };
  const q = s => `"${String(s).replace(/"/g, '""')}"`;
  const search = () => p.getByRole('searchbox', { name: 'Search records', exact: true });
  try {
    await p.goto(env.cms);
    await Promise.race([p.getByRole('textbox', { name: 'Email', exact: true }).waitFor().catch(() => {}), p.getByRole('grid').first().waitFor().catch(() => {})]);
    if (await p.getByRole('textbox', { name: 'Email', exact: true }).isVisible().catch(() => false)) {
      await p.getByRole('textbox', { name: 'Email', exact: true }).fill('qa-r3@example.test');
      await p.getByRole('textbox', { name: 'Password', exact: true }).fill('qa');
      await p.getByRole('button', { name: 'Log in', exact: true }).click();
    }
    await p.getByRole('grid', { name: 'Articles table' }).waitFor();
    headers = { Authorization: `Bearer ${await p.evaluate(() => JSON.parse(localStorage.getItem('three-acts:cms-session:v1')).session.token)}` };
    const articles = await all('articles');

    // 1. Export view (filtered): exact rows; rich bodies exact.
    await step('export-view', async () => {
      await p.getByRole('combobox', { name: 'Status', exact: true }).click();
      await p.getByRole('option', { name: /^Published/ }).first().click();
      await p.waitForTimeout(300);
      await search().fill('field');
      await p.waitForTimeout(300);
      const visible = await p.getByRole('grid', { name: 'Articles table' }).getByRole('row').evaluateAll(rs => rs.slice(1).map(r => r.getAttribute('data-record-id')));
      const f = await download(() => p.getByRole('button', { name: 'Export view', exact: true }).click());
      const rows = toObjects(parseCsv(f.text));
      note(`export view ${f.name}: ${rows.length} rows; columns ${Object.keys(rows[0] || {}).join(',')}`);
      check(rows.length === visible.length && rows.every(r => visible.includes(r.id)), `Export view writes exactly the ${visible.length} filtered rows`);
      const mism = rows.filter(r => { const a = articles.find(x => x.id === r.id); return !a || a.values.body !== r.body || a.values.title !== r.title || a.values.excerpt !== r.excerpt; });
      const fresh = await all('articles');
      const mism2 = rows.filter(r => { const a = fresh.find(x => x.id === r.id); return !a || a.values.body !== r.body || a.values.title !== r.title || a.values.excerpt !== r.excerpt; });
      if (mism2.length) note(`mismatches: ${JSON.stringify(mism2.slice(0, 2).map(r => { const a = fresh.find(x => x.id === r.id); return { id: r.id, csv: String(r.body).slice(0, 120), api: String(a?.values.body).slice(0, 120) }; }))}`);
      note(`formatted bodies among exported rows: ${rows.filter(r => /\n/.test(r.body) && /\*\*|^## /m.test(r.body)).length}`);
      check(mism2.length === 0, `body/title/excerpt cells equal the stored values (${mism2.length} mismatches)`);
      await search().fill('');
      await p.getByRole('combobox', { name: 'Status', exact: true }).click();
      await p.getByRole('option', { name: 'All statuses' }).click();
      await p.waitForTimeout(300);
    });

    // 2. Export a selection that includes a rich body.
    await step('export-selected', async () => {
      const richest = articles.filter(a => /^## /m.test(a.values.body || '') && /\*\*/.test(a.values.body || ''));
      const rich = [...richest, ...articles.filter(a => !richest.includes(a) && /\n/.test(a.values.body || ''))].slice(0, 2); // r3: seeds carry few formatted bodies
      await p.getByRole('button', { name: 'Select', exact: true }).click();
      for (const r of rich) await p.locator(`[role="row"][data-record-id="${r.id}"]`).click();
      const f = await download(() => p.getByRole('main').getByRole('button', { name: 'Export', exact: true }).first().click());
      const rows = toObjects(parseCsv(f.text));
      check(rows.length === rich.length && rich.every(r => rows.some(x => x.id === r.id && x.body === r.values.body)), `selected export has exactly the ${rich.length} selected records with their rich bodies verbatim (${f.name})`);
      await p.getByRole('button', { name: 'Cancel', exact: true }).click();
    });

    // 3. Import: Markdown body, quoted commas, multiline, doubled quotes; reopen renders formatting.
    const title = `QA r3 import ${stamp}`;
    const slug = `qa-r3-import-${stamp}`;
    const md = 'Intro with **bold**, *italic* and `code`, plus "quoted" words.\n\n## Imported heading\n\n### Smaller heading\n\n- first, with a comma\n- second\n\n1. one\n2. two\n\n> quoted line\n\nSee [the docs](https://threeacts.dev/docs).';
    await step('import-valid', async () => {
      const csv = ['title,slug,excerpt,body,author,category,tags,publishedAt,featured',
        [q(title), slug, q('An excerpt, with a comma\nand a "second" line'), q(md), 'maya-rosenberg', 'guides', q('csv, import'), '2026-11-06T09:00', 'yes'].join(',')].join('\r\n');
      await openImport();
      await loadCsv('qa-r3-import.csv', csv);
      const text = await dlg().innerText();
      check(/Creates 1 new unpublished record/.test(text), 'preview states it creates 1 new unpublished record');
      check(await p.getByRole('region', { name: 'Import preview' }).count() === 1, 'a preview region is shown');
      await p.screenshot({ path: `${out}/${env.tag}-io-import-preview.png` });
      await p.getByRole('button', { name: 'Import 1 row', exact: true }).click();
      await dlg().waitFor({ state: 'hidden', timeout: 10000 });
      const rec = (await all('articles')).find(r => r.values.slug === slug);
      check(Boolean(rec) && rec.publishStatus === 'not_published', 'import created the record as unpublished');
      check(rec.values.body === md, 'imported body equals the CSV cell exactly');
      check(rec.values.excerpt === 'An excerpt, with a comma\nand a "second" line', 'quoted comma, doubled quotes and a line break preserved');
      check(rec.values.tags === 'csv, import' && rec.values.featured === true && rec.values.author === 'maya-rosenberg' && rec.values.category === 'guides', 'tags, boolean and references imported');
      check(typeof rec.values.readingTime === 'number' && rec.values.readingTime >= 1, `reading time computed on import (${rec.values.readingTime})`);
      await search().fill(title); await p.waitForTimeout(300);
      await p.getByRole('gridcell', { name: title, exact: true }).click();
      const ed = p.locator('[contenteditable="true"]').first();
      await ed.locator('h2').waitFor();
      const writes = []; const h = r => { if (r.method() === 'PUT') writes.push(r.url()); }; p.on('request', h);
      check(await ed.locator('h2').innerText() === 'Imported heading' && await ed.locator('h3').count() === 1 && await ed.locator('strong').count() === 1 && await ed.locator('em').count() === 1 && await ed.locator('code').count() === 1 && await ed.locator('ul li').count() === 2 && await ed.locator('ol li').count() === 2 && await ed.locator('blockquote').count() === 1 && await ed.locator('a[href="https://threeacts.dev/docs"]').count() === 1, 'the imported record renders H2, H3, bold, italic, code, both lists, quote and link');
      await p.waitForTimeout(2000);
      p.off('request', h);
      check(writes.length === 0, 'opening the imported record writes nothing');
      await p.screenshot({ path: `${out}/${env.tag}-io-imported-editor.png` });
      await p.getByRole('button', { name: 'Back to table', exact: true }).click();
      await search().fill('');
    });

    // 4. Round trip: export the imported record, re-import with a new slug → identical values.
    await step('round-trip', async () => {
      await search().fill(title); await p.waitForTimeout(300);
      const f = await download(() => p.getByRole('button', { name: 'Export view', exact: true }).click());
      await search().fill('');
      const rows = parseCsv(f.text);
      const head = rows[0]; const row = rows[1];
      row[head.indexOf('slug')] = `${slug}-rt`;
      row[head.indexOf('title')] = `${title} RT`;
      await openImport();
      await loadCsv('qa-r3-roundtrip.csv', [head.map(q).join(','), row.map(q).join(',')].join('\n'));
      const issues = await dlg().getByRole('alert').allInnerTexts();
      check(issues.length === 0, `re-importing an export shows no issues (${issues.join(' | ')})`);
      await p.getByRole('button', { name: 'Import 1 row', exact: true }).click();
      await dlg().waitFor({ state: 'hidden', timeout: 10000 });
      const both = (await all('articles')).filter(r => [slug, `${slug}-rt`].includes(r.values.slug));
      const [a, b] = [both.find(r => r.values.slug === slug), both.find(r => r.values.slug === `${slug}-rt`)];
      const keys = ['body', 'excerpt', 'tags', 'publishedAt', 'author', 'category', 'featured', 'readingTime'];
      check(a && b && keys.every(k => JSON.stringify(a.values[k]) === JSON.stringify(b.values[k])), `export → import keeps ${keys.join(', ')} identical`);
    });

    // 5. Row errors: bad number, in-file duplicate, slug already used by an existing record (flagged in preview).
    await step('row-errors', async () => {
      await p.getByRole('button', { name: /^Article categories\s+\d+$/ }).click();
      await p.getByRole('grid', { name: 'Article categories table' }).waitFor();
      const existing = (await all('article-categories'))[0].values.slug;
      const csv = `name,slug,sortOrder,description\nQA r3 import good ${stamp},qa-r3-import-good-${stamp},3,"Line one\nLine two, with comma"\nQA r3 import badnum ${stamp},qa-r3-import-badnum-${stamp},not-a-number,x\nQA r3 import dupe ${stamp},qa-r3-import-good-${stamp},4,y\nQA r3 import taken ${stamp},${existing},5,z`;
      await openImport();
      await loadCsv('qa-r3-errors.csv', csv);
      const t = await dlg().innerText();
      note(`category import issues: ${JSON.stringify((await dlg().getByRole('alert').allInnerTexts()).map(s => s.replace(/\s+/g, ' ')))}`);
      check(/Row 3/.test(t) && /Sort order/i.test(t), 'bad number reported with its row and field');
      check(/Row 4/.test(t) && /duplicates row 2/i.test(t), 'in-file duplicate slug reported with its row');
      check(/Row 5/.test(t) && /already used by an existing record/i.test(t), 'a slug already used by an existing record is flagged in the preview with its row');
      const btn = dlg().getByRole('button', { name: /^Import \d+ rows?$/ });
      check(await btn.isDisabled(), 'import is blocked while any row is invalid');
      await p.screenshot({ path: `${out}/${env.tag}-io-row-errors.png` });
      await dlg().getByRole('button', { name: 'Cancel', exact: true }).click();
      await p.getByRole('button', { name: /^Articles\s+\d+$/ }).click();
      await p.getByRole('grid', { name: 'Articles table' }).waitFor();
      const csv2 = `title,slug,excerpt,body,publishedAt,featured\nQA r3 import baddate ${stamp},qa-r3-import-baddate-${stamp},e,b,31/31/2026,maybe\nQA r3 import missing ${stamp},,e,b,2026-11-06T09:00,no`;
      await openImport();
      await loadCsv('qa-r3-errors2.csv', csv2);
      const t2 = await dlg().innerText();
      note(`article import issues: ${JSON.stringify((await dlg().getByRole('alert').allInnerTexts()).map(s => s.replace(/\s+/g, ' ')))}`);
      check(/Row 2/.test(t2) && /Published at/i.test(t2) && /Featured/i.test(t2), 'bad date and bad boolean reported against row 2');
      note(`row with an empty slug/title-derived slug: ${/Row 3/.test(t2) ? 'flagged' : 'accepted (slug generated or allowed empty)'}`);
      await dlg().getByRole('button', { name: 'Cancel', exact: true }).click();
      check(!(await all('articles')).some(r => String(r.values.title).includes(`QA r3 import baddate ${stamp}`)), 'nothing created by the refused imports');
    });
    // r3: mapping aliases, required markers, Untitled warnings, unknown/by-name references.
    await step('mapping-references', async () => {
      await p.getByRole('button', { name: /^Articles\s+\d+$/ }).click();
      await p.getByRole('grid', { name: 'Articles table' }).waitFor();
      // A Webflow-style export: "Name" for the title, an unknown author, a category given by its name.
      const csv = `Name,Slug,Excerpt,Body,Author,Category\nQA r3 import alias ${stamp},qa-r3-import-alias-${stamp},e,"## H\n\nBody",nobody-by-this-slug,Guides\n,qa-r3-import-blank-${stamp},e,b,maya-rosenberg,guides`;
      await openImport();
      await loadCsv('qa-r3-alias.csv', csv);
      const titleMap = await dlg().getByRole('combobox', { name: /^Title/ }).innerText().catch(() => '?');
      note(`Title maps to column: ${JSON.stringify(titleMap.trim())}`);
      check(/Name/.test(titleMap), 'a "Name" column maps to Title automatically');
      const labels = await dlg().getByRole('combobox').evaluateAll(els => els.map(el => { const id = el.getAttribute('aria-labelledby') || ''; return id.split(' ').map(i => document.getElementById(i)?.textContent || '').join(' ').trim() || el.getAttribute('aria-label') || ''; }));
      note(`mapping combobox names: ${JSON.stringify(labels)}`);
      const visibleMarkers = await dlg().locator('text=*').count().catch(() => 0);
      check(labels.some(l => /Title.*required/i.test(l)) && labels.some(l => /Author.*required/i.test(l)), 'required fields are marked in the mapping (accessible name)');
      note(`visible asterisks in the mapping: ${visibleMarkers}`);
      const t = await dlg().innerText();
      const issues = (await dlg().getByRole('alert').allInnerTexts()).map(x => x.replace(/\s+/g, ' '));
      note(`issues: ${JSON.stringify(issues)}; dialog text excerpt: ${JSON.stringify(t.replace(/\s+/g, ' ').slice(0, 600))}`);
      check(/Row 2/.test(t) && /nobody-by-this-slug/.test(t) && /matches no author/i.test(t), 'an author that matches no record is flagged with its row');
      check(/Guides/.test(t) && /Use “guides”/.test(t), 'a category given by its name is flagged with the slug to use');
      check(/1 row has no Title and will import as “Untitled”/.test(t), 'a blank title cell is warned about ("Untitled")');
      check(await dlg().getByRole('button', { name: /^Import \d+ rows?$/ }).isDisabled(), 'import is blocked while references match nothing');
      await p.screenshot({ path: `${out}/${env.tag}-io-alias-references.png` });
      await dlg().getByRole('button', { name: 'Cancel', exact: true }).click();
      // No title column at all.
      await openImport();
      await loadCsv('qa-r3-notitle.csv', `slug,excerpt\nqa-r3-import-notitle-${stamp},e`);
      const t2 = await dlg().innerText();
      check(/Title isn’t mapped to a column, so this row will import as “Untitled”/.test(t2), 'an unmapped title warns that rows import as "Untitled"');
      await dlg().getByRole('button', { name: 'Cancel', exact: true }).click();
      check(!(await all('articles')).some(r => String(r.values.slug).includes(`qa-r3-import-alias-${stamp}`) || String(r.values.slug).includes(`qa-r3-import-notitle-${stamp}`)), 'nothing created by the cancelled imports');
    });
    return { log };
  } finally {
    for (const c of ['articles', 'article-categories']) {
      for (const r of (await all(c).catch(() => []))) if (JSON.stringify(r.values).includes(String(stamp))) await p.request.delete(`${col(c)}/${r.id}`, { headers }).catch(() => {});
    }
    await ctx.close();
  }
}
