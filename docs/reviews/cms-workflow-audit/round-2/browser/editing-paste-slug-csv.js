// Pasting from other apps, typed list numbers, slug advice and the CSV round
// trip, against the real API. Clipboard samples follow the HTML that Word
// (desktop and online), Google Docs, Apple's apps and web pages write.
// Isolation: creates one draft FAQ and draft Article categories, and deletes them.
async page => {
  const env = page.cmsAuditEnv ?? globalThis.CMS_AUDIT_ENV;
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  page = await ctx.newPage();
  const results = [];
  const check = (condition, message) => { results.push(`${condition ? 'PASS' : 'FAIL'} ${message}`); };
  const records = (collection) => `${env.api}/api/cms/collections/${collection}/records`;
  const made = [];
  let headers;
  const create = async (collection, values) => {
    const body = await (await page.request.post(records(collection), { headers, data: { values } })).json();
    if (!body.ok) throw new Error(JSON.stringify(body));
    made.push([collection, body.data.id]);
    return body.data;
  };
  const list = async (collection) => (await (await page.request.get(records(collection), { headers })).json()).data.records;

  const mso = (level, lfo, marker, text, font = 'Symbol') =>
    `<p class=MsoListParagraphCxSpMiddle style='margin-left:${level * 0.5}in;mso-add-space:auto;text-indent:-.25in;mso-list:l${lfo} level${level} lfo${lfo}'><![if !supportLists]><span style='font-family:${font}'><span style='mso-list:Ignore'>${marker}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;&nbsp; </span></span></span><![endif]>${text}<o:p></o:p></p>\n`;
  const word = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><style>p.MsoNormal{margin:0}</style></head><body lang=EN-US><!--StartFragment-->
<p class=MsoNormal>Before the list<o:p></o:p></p>
${mso(1, 1, '·', 'First <b>bold</b> bullet')}${mso(2, 1, 'o', 'Nested bullet', '"Courier New"')}${mso(1, 1, '·', 'Second bullet')}
<p class=MsoNormal>Between<o:p></o:p></p>
${mso(1, 2, '1.', 'Step one')}${mso(2, 2, 'a.', 'Sub step')}${mso(1, 2, '2.', 'Step two')}
<p class=MsoNormal>Resumed<o:p></o:p></p>
${mso(1, 2, '3.', 'Step three')}<!--EndFragment--></body></html>`;

  const online = (tag, start, level, text) => `<div class="ListContainerWrapper SCXW1"><${tag}${start ? ` start="${start}"` : ''} class="${tag === 'ol' ? 'NumberListStyle1' : 'BulletListStyle1'}" role="list"><li data-leveltext="" data-aria-level="${level}" class="ListItemWrapper" role="listitem"><p class="Paragraph"><span class="TextRun"><span class="NormalTextRun">${text}</span></span><span class="EOP">&#160;</span></p></li></${tag}></div>`;
  const wordOnline = online('ul', 0, 1, 'Online bullet') + online('ul', 0, 1, 'Another bullet') +
    '<div class="OutlineElement"><p class="Paragraph"><span class="TextRun">Then numbers</span></p></div>' +
    online('ol', 1, 1, 'Online one') + online('ol', 2, 1, 'Online two') + online('ol', 3, 1, 'Online three');

  const gp = (text) => `<p dir="ltr" style="line-height:1.38" role="presentation"><span style="font-size:11pt;font-weight:400">${text}</span></p>`;
  const docs = `<meta charset='utf-8'><b style="font-weight:normal;" id="docs-internal-guid-1a2b"><ul style="margin-top:0"><li dir="ltr" aria-level="1">${gp('Docs bullet')}</li><ul><li dir="ltr" aria-level="2">${gp('Docs nested')}</li></ul><li dir="ltr" aria-level="1">${gp('Docs last')}</li></ul><br /><div dir="ltr" align="left"><table style="border:none"><colgroup><col width="300"/><col width="300"/></colgroup><tbody><tr style="height:0pt"><td style="border:solid #000 1pt">${gp('Cell A')}</td><td>${gp('Cell B')}</td></tr><tr><td>${gp('Cell C')}</td><td>${gp('Cell <br/>D')}</td></tr></tbody></table></div></b>`;

  const apple = `<meta charset="utf-8"><meta name="Generator" content="Cocoa HTML Writer"><style>p.p1{margin:0}</style>
<ul class="ul1"><li class="li1">Notes bullet</li><ul class="ul2"><li class="li1">Notes nested</li></ul></ul>
<table cellspacing="0" cellpadding="0" class="t1"><tbody>
<tr><td valign="top" class="td1"><p class="p1">Day</p></td><td valign="top" class="td1"><p class="p1">Hours</p></td></tr>
<tr><td valign="top" class="td1"><p class="p1">Monday</p></td><td valign="top" class="td1"><p class="p1">9 to 5</p></td></tr>
</tbody></table>`;

  const web = `<h1>Web title</h1><p>Read <a href="https://example.com/a">this link</a> and <em>that</em>.</p><ul><li>web item</li></ul>
<table role="presentation"><tr><td><h2>Layout heading</h2><p>Layout paragraph one.</p><p>Layout paragraph two.</p></td></tr></table>
<table><caption>Prices</caption><thead><tr><th>Item</th><th>Price</th></tr></thead><tbody><tr><td><strong>Tea</strong></td><td>£2</td></tr><tr><td></td><td></td></tr></tbody></table>`;

  try {
    ({ headers } = await env.signIn(page, env));
    const stamp = Date.now();
    const question = `Paste fixture ${stamp}`;
    const faq = await create('faqs', { question, answer: '', topic: '' });
    await env.openCollection(page, 'FAQs');
    await page.getByRole('gridcell', { name: question, exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Answer' });
    await editor.waitFor();
    const clear = async () => {
      await editor.click();
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.press('Delete');
      // Deleting a lone list leaves the list; take the block back to a paragraph.
      await page.keyboard.press('Backspace');
      await page.keyboard.press('Backspace');
    };
    /** The editor's blocks as "tag: text" lines, lists item by item. */
    const blocks = () => editor.evaluate((root) => [...root.children].map((block) =>
      block.tagName === 'UL' || block.tagName === 'OL'
        ? `${block.tagName.toLowerCase()}: ${[...block.children].map((item) => item.textContent.trim()).join(' / ')}`
        : `${block.tagName.toLowerCase()}: ${block.textContent.trim()}`).filter((line) => !/: $/.test(line)));
    const paste = async (html, text = 'clipboard text') => {
      await clear();
      await editor.evaluate((root, data) => {
        const clipboardData = new DataTransfer();
        if (data.html) clipboardData.setData('text/html', data.html);
        clipboardData.setData('text/plain', data.text);
        root.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
      }, { html, text });
      return blocks();
    };
    const same = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected), `${message}${JSON.stringify(actual) === JSON.stringify(expected) ? '' : `: ${JSON.stringify(actual)}`}`);

    same(await paste(word), ['p: Before the list', 'ul: First bold bullet / Nested bullet / Second bullet', 'p: Between', 'ol: Step one', 'p: a. Sub step', 'p: 2. Step two', 'p: Resumed', 'p: 3. Step three'], 'Word bullets and numbering from 1 paste as lists; other numbers and labels stay as text');
    check(await editor.locator('li strong').count() === 1 && !(await editor.innerText()).includes('·'), 'Word bold survives and no bullet characters remain');
    same(await paste(wordOnline), ['ul: Online bullet / Another bullet', 'p: Then numbers', 'ol: Online one / Online two / Online three'], 'Word online one-item lists paste as whole lists');
    same(await paste(docs), ['ul: Docs bullet / Docs nested / Docs last', 'p: Cell A | Cell B', 'p: Cell C | Cell D'], 'Google Docs lists paste as lists and table rows as separate lines');
    same(await paste(apple), ['ul: Notes bullet / Notes nested', 'p: Day | Hours', 'p: Monday | 9 to 5'], 'Apple Notes list and table stay readable');
    same(await paste(web), ['h2: Web title', 'p: Read this link and that.', 'ul: web item', 'h2: Layout heading', 'p: Layout paragraph one.', 'p: Layout paragraph two.', 'p: Prices', 'p: Item | Price', 'p: Tea | £2'], 'a web page keeps its structure, its data table one line per row');
    check(await editor.locator('a[href="https://example.com/a"]').count() === 1 && await editor.locator('strong').count() === 1, 'links and bold survive the web page paste');
    same(await paste('<table><tbody><tr><td>one cell</td></tr></tbody></table>'), ['p: one cell'], 'a single copied cell pastes as its text');
    same(await paste('<ol start="5"><li>fifth</li><li>sixth</li></ol>'), ['p: 5. fifth', 'p: 6. sixth'], 'a pasted list starting at 5 keeps its numbers');
    same(await paste('<ol><li>first</li><li>second</li></ol>'), ['ol: first / second'], 'a list starting at 1 pastes as a list');
    same(await paste('<ol start="2"><li><p>Mix.</p><p>Use a bucket.</p><pre>stir --slow</pre></li><li><p>Apply.</p></li></ol>'), ['p: 2. Mix.', 'p: Use a bucket.', 'p: stir --slow', 'p: 3. Apply.'], 'every paragraph of a numbered item survives');
    same(await paste('<ol start="5"><li>five<ul><li>sub</li></ul></li><li>six</li></ol>'), ['p: 5. five', 'ul: sub', 'p: 6. six'], 'nested items do not shift the numbers');
    same(await paste('<ul><li>a<ul><li>b</li></ul></li><p>Stray</p><li>Before<ul><li>c</li></ul>After</li></ul>'), ['ul: a / b / Stray / Before / c / After'], 'loose text in a nested list is kept, apart');
    const labels = [['Article I.', 'Scope'], ['1.1.', 'Term'], ['Q1:', 'Why'], ['a)', 'First'], ['C.', 'Third'], ['iv.', 'Fourth']];
    same(await paste(labels.map(([marker, text]) => mso(1, 3, marker, text)).join('')), labels.map(([marker, text]) => `p: ${marker} ${text}`), 'Word labels are kept as written');
    check((await paste('', '5. fifth\n6. sixth')).join(' ') .includes('5. fifth') && await editor.locator('ol').count() === 0, 'plain text numbered from 5 stays text');
    same(await paste('', '1. first\n2. second'), ['ol: first / second'], 'plain text numbered from 1 still becomes a list');

    await clear();
    await page.keyboard.type('2024. The year we moved.', { delay: 5 });
    same(await blocks(), ['p: 2024. The year we moved.'], 'typing "2024. " stays text');
    await page.keyboard.press('Enter');
    await page.keyboard.type('1. Start', { delay: 5 });
    same(await blocks(), ['p: 2024. The year we moved.', 'ol: Start'], 'typing "1. " starts a list');
    let answer = '';
    for (let attempt = 0; attempt < 50 && !answer.includes('Start'); attempt++) {
      await page.waitForTimeout(200);
      answer = (await (await page.request.get(`${records('faqs')}/${faq.id}`, { headers })).json()).data.values.answer;
    }
    check(answer === '2024\\. The year we moved.\n\n1. Start', `the year is stored as text: ${JSON.stringify(answer)}`);
    await page.reload();
    await env.openCollection(page, 'FAQs');
    await page.getByRole('gridcell', { name: question, exact: true }).click();
    await editor.waitFor();
    same(await blocks(), ['p: 2024. The year we moved.', 'ol: Start'], 'and reads back the same');

    // Slug advice.
    const name = `Slug fixture ${stamp}`;
    const category = await create('article-categories', { name, slug: `slug-fixture-${stamp}`, description: '-30% winter sale\n- first point' });
    const formula = await create('article-categories', { name: `=1+1 ${stamp}`, slug: `formula-fixture-${stamp}`, description: `'-quoted ${stamp}` });
    await page.reload();
    await env.openCollection(page, 'Article categories');
    await page.getByRole('gridcell', { name, exact: true }).click();
    const slug = page.getByRole('textbox', { name: 'Slug', exact: true });
    await slug.fill(`2024/my post ${stamp}`);
    await page.getByText('A slug can’t contain “/”.', { exact: false }).waitFor({ timeout: 5000 }).then(() => check(true, 'a slash is named at the slug field'), () => check(false, 'a slash is named at the slug field'));
    await page.getByRole('button', { name: `Use “2024-my-post-${stamp}”`, exact: true }).click();
    check(await slug.inputValue() === `2024-my-post-${stamp}` && await page.getByText('A slug can’t', { exact: false }).count() === 0, 'the suggested slug replaces it and the message goes');
    await slug.fill(`slug-fixture-${stamp}`);

    // CSV: export the two fixtures, import the file again under new slugs.
    await page.getByRole('button', { name: 'Back to table', exact: true }).first().click();
    await page.getByRole('searchbox', { name: 'Search records', exact: true }).fill(String(stamp));
    await page.waitForTimeout(500);
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export view', exact: true }).click()]);
    const csv = (await (await download.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString('utf8')));
    check(csv.includes(`'=1+1 ${stamp}`) && csv.includes("'-30% winter sale"), 'the export still guards formula characters');
    await page.getByRole('searchbox', { name: 'Search records', exact: true }).fill('');
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await page.locator('input[type=file]').setInputFiles({ name: 'round-trip.csv', mimeType: 'text/csv', buffer: Buffer.from(csv.replaceAll('-fixture-', '-again-')) });
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: /^Import 2 / }).click();
    let again = [];
    for (let attempt = 0; attempt < 50 && again.length < 2; attempt++) {
      await page.waitForTimeout(200);
      again = (await list('article-categories')).filter((record) => String(record.values.slug).includes(`-again-${stamp}`));
    }
    again.forEach((record) => made.push(['article-categories', record.id]));
    for (const original of [category, formula]) {
      const copy = again.find((record) => record.values.slug === original.values.slug.replace('-fixture-', '-again-'));
      check(Boolean(copy) && copy.values.name === original.values.name && copy.values.description === original.values.description, `export and import return ${JSON.stringify(original.values.description)} unchanged`);
    }
    return { env: { cms: env.cms, api: env.api, tag: env.tag }, results };
  } finally {
    for (const [collection, id] of made) await page.request.delete(`${records(collection)}/${id}`, { headers }).catch(() => {});
    await ctx.close();
  }
}
