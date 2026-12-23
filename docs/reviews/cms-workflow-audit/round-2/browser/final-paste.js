// Final functional review: rich-text paste is reduced to the supported subset, a pasted
// image is refused visibly, and the editor renders the stored formatting.
// One "QA final paste" article fixture, created via the API and deleted.
async page => {
  const env = Object.assign({ cms: 'http://localhost:5196', api: 'http://localhost:5195', tag: 'final' }, page.cmsAuditEnv || {});
  const out = env.out || '/Users/Craig/Developer/Projects/three-acts/output/playwright/cms-audit-r2/review-functional-final';
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  const p = await ctx.newPage();
  const log = [];
  const pass = m => log.push(`PASS ${m}`), fail = m => log.push(`FAIL ${m}`), note = m => log.push(`NOTE ${m}`);
  const check = (ok, m) => (ok ? pass(m) : fail(m));
  const statusIs = (label, timeout = 12000) => p.waitForFunction(text => [...document.querySelectorAll('[role="status"]')].some(el => el.textContent === text), label, { timeout });
  const base = `${env.api}/api/cms/collections/articles/records`;
  let headers, id;
  try {
    await p.goto(env.cms);
    const email = p.getByRole('textbox', { name: 'Email', exact: true });
    await Promise.race([email.waitFor().catch(() => {}), p.getByRole('grid').first().waitFor().catch(() => {})]);
    if (await email.isVisible().catch(() => false)) { await email.fill('qa-final@example.test'); await p.getByRole('textbox', { name: 'Password', exact: true }).fill('qa'); await p.getByRole('button', { name: 'Log in', exact: true }).click(); }
    await p.getByRole('grid').first().waitFor();
    headers = { Authorization: `Bearer ${await p.evaluate(() => JSON.parse(localStorage.getItem('three-acts:cms-session:v1')).session.token)}` };
    const title = `QA final paste ${Date.now()}`;
    id = (await (await p.request.post(base, { headers, data: { values: { title, slug: title.toLowerCase().replace(/\W+/g, '-'), body: 'Start.' } } })).json()).data.id;
    await p.reload();
    await p.getByRole('gridcell', { name: title, exact: true }).click();
    const body = p.getByRole('textbox', { name: 'Body', exact: true });
    await body.waitFor();
    await body.click();
    // Put the caret at the end of the document (Meta+End does not move it on macOS Chrome).
    await body.evaluate(el => { const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
    await p.keyboard.press('End');
    await p.keyboard.press('Enter');
    const html = '<h1>Pasted H1</h1><p><span style="color:red">Red</span> <u>under</u> <a href="javascript:alert(1)">bad</a> <a href="https://example.com/ok">good</a> <a href="data:text/html,x">data</a></p><table><tr><td>cell</td></tr></table><script>alert(1)</script><h4>Deep heading</h4><ul><li>one<ul><li>nested</li></ul></li></ul>';
    await body.evaluate((el, html) => { const dt = new DataTransfer(); dt.setData('text/html', html); dt.setData('text/plain', 'x'); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, html);
    await statusIs('Saved'); await p.waitForTimeout(1500);
    const md = String((await (await p.request.get(`${base}/${id}`, { headers })).json()).data.values.body);
    note(`body after HTML paste: ${JSON.stringify(md)}`);
    check(!/javascript:|data:/i.test(md) && !/<script|<table|<span|style=|<u>/i.test(md), 'paste drops script, table, styles, underline, javascript: and data: links');
    check(md.includes('[good](https://example.com/ok)') && !/^# /m.test(md) && !/^#### /m.test(md), 'paste keeps the safe link and maps H1/H4 to supported levels');
    check(/^Start\.\n\n## Pasted H1/m.test(md), 'pasted content lands after the existing text');
    const before = md;
    await body.evaluate(el => { const dt = new DataTransfer(); dt.setData('text/html', '<p><s>R500</s> <a href="tel:+27215550100">Call</a></p>'); dt.setData('text/plain', 'R500 Call'); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
    await p.getByText(/Struck-through text is now ordinary text.*Phone links can’t go in the body/).first().waitFor({ timeout: 5000 });
    pass('struck-through text and a phone link are pasted as text, and said so');
    await body.press('ControlOrMeta+z');
    await statusIs('Saved'); await p.waitForTimeout(1500);
    await body.evaluate(el => { const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'pasted.png', { type: 'image/png' })); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
    await p.waitForTimeout(800);
    const msg = await p.locator('[role=alert], [role=status]').filter({ hasText: /image/i }).allInnerTexts();
    check(msg.length > 0, `a pasted image is refused visibly (${msg.join(' | ')})`);
    await p.waitForTimeout(1500);
    check(String((await (await p.request.get(`${base}/${id}`, { headers })).json()).data.values.body) === before, 'the pasted image did not change the body');
    check(await body.locator('h2, h3').count() >= 1 && await body.locator('a[href="https://example.com/ok"]').count() === 1, 'the editor preserves the headings and safe link');
    await p.screenshot({ path: `${out}/${env.tag}-paste-editor.png` });
    return { log };
  } finally {
    if (id) await p.request.delete(`${base}/${id}`, { headers }).catch(() => {});
    await ctx.close();
  }
}
