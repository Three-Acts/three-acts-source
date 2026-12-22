// Final interface review UXF-03 / UXF-04 / UXF-09: editing long bodies on small
// screens and by keyboard.
// - UXF-09 (1440×1000): typing after scrolling past the caret
//   brings the caret into view below the sticky toolbar, never under it.
// - UXF-03 (1440×1000): the editor body can be reached and scrolled by keyboard —
//   Tab reaches the scroll region with a visible focus ring, PageDown/End scroll.
// One long fixture article is created through the API and deleted afterwards.
async page => {
  const env = Object.assign({
    cms: 'http://localhost:5194',
    api: 'http://localhost:5195',
    out: '/Users/Craig/Developer/Projects/three-acts/output/playwright/cms-audit-r2/d-composition',
    tag: 'after',
    email: 'compact-editing@example.test',
    password: 'audit-local'
  }, globalThis.CMS_AUDIT_ENV || page.cmsAuditEnv || {});
  const results = [];
  const failures = [];
  // Soft: every check runs and reports; the run fails at the end if any failed.
  const check = (condition, message) => { results.push(`${condition ? 'PASS' : 'FAIL'} ${message}`); if (!condition) failures.push(message); };
  const base = `${env.api}/api/cms/collections/articles/records`;
  const contexts = [];
  let headers;
  let fixture;

  async function open(width, height) {
    const ctx = await page.context().browser().newContext({ viewport: { width, height } });
    contexts.push(ctx);
    const p = await ctx.newPage();
    p.on('dialog', dialog => dialog.type() === 'beforeunload' ? dialog.accept() : dialog.dismiss());
    await env.signIn(p, env);
    await p.getByRole('grid', { name: 'Articles table', exact: true }).waitFor();
    if (!fixture) {
      const token = await p.evaluate(() => JSON.parse(localStorage.getItem('three-acts:cms-session:v1')).session.token);
      headers = { Authorization: `Bearer ${token}` };
      const stamp = Date.now();
      const body = Array.from({ length: 60 }, (_, index) => `## Section ${index}\n\nParagraph ${index} has the word marker${index} in it. ` + 'word '.repeat(70)).join('\n\n');
      fixture = (await (await p.request.post(base, { headers, data: { values: { title: `Compact editing ${stamp}`, slug: `compact-editing-${stamp}`, excerpt: 'Fixture.', body } } })).json()).data;
      await p.reload();
      await p.getByRole('grid', { name: 'Articles table', exact: true }).waitFor();
    }
    await p.getByRole('searchbox').first().fill(fixture.values.title);
    await p.getByRole('gridcell', { name: fixture.values.title, exact: true }).click();
    await p.getByRole('textbox', { name: 'Title', exact: true }).waitFor();
    await p.waitForFunction(() => document.querySelector('.ProseMirror[contenteditable="true"]')?.textContent.includes('marker59'), null, { timeout: 15000 });
    await p.waitForTimeout(400);
    return p;
  }

  // Selects one marker word by double-clicking it (scrolling it into the middle of the screen first).
  async function selectMarker(p, n) {
    const point = await p.evaluate(word => {
      const walker = document.createTreeWalker(document.querySelector('.ProseMirror[contenteditable="true"]'), NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const at = node.data.indexOf(word);
        if (at < 0) continue;
        node.parentElement.scrollIntoView({ block: 'center' });
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + word.length);
        const rect = range.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      }
      return null;
    }, `marker${n}`);
    if (!point) throw new Error(`marker${n} not found in the editable body`);
    await p.waitForTimeout(150);
    await p.mouse.dblclick(point.x, point.y);
    await p.waitForTimeout(100);
    return p.evaluate(() => window.getSelection()?.toString());
  }

  const toolbarBox = p => p.getByRole('toolbar', { name: 'Formatting' }).evaluate(el => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; });
  const headerBottom = p => p.evaluate(() => Math.round(document.querySelector('#record-editor header').getBoundingClientRect().bottom));
  const caretTop = p => p.evaluate(() => {
    const range = window.getSelection()?.getRangeAt(0);
    const rect = range?.getClientRects()[0] ?? range?.getBoundingClientRect();
    return rect ? Math.round(rect.top) : null;
  });
  const linkInputInView = async p => {
    const input = p.getByRole('textbox', { name: 'Link address', exact: true });
    await input.waitFor({ timeout: 5000 });
    await p.waitForTimeout(250);
    return input.evaluate(el => {
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: innerHeight, focused: document.activeElement === el, inView: r.top >= 0 && r.bottom <= innerHeight };
    });
  };
  const closeLink = async p => {
    await p.keyboard.press('Escape');
    await p.getByRole('textbox', { name: 'Link address', exact: true }).waitFor({ state: 'detached' });
  };

  try {
    // The compact (390×844, 720×500) checks went with the narrow layouts: below 1024px the
    // workspace is covered by the minimum-width barrier (minimum-width.js).

    // --- Desktop: UXF-09 and UXF-03
    const p = await open(1440, 1000);
    await selectMarker(p, 48);
    await p.keyboard.press('ArrowRight');
    await p.evaluate(() => {
      let el = document.querySelector('.ProseMirror');
      while (el && !(el.scrollHeight > el.clientHeight + 10 && /(auto|scroll)/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
      el?.scrollBy(0, 700);
    });
    await p.waitForTimeout(150);
    await p.keyboard.press('q');
    await p.waitForTimeout(250);
    const caret = await caretTop(p);
    const bar = await toolbarBox(p);
    check(caret !== null && bar.bottom > 0 && caret >= bar.bottom && caret < 1000, `1440x1000: after typing, the caret (y ${caret}) is on-screen below the sticky toolbar (bottom ${bar.bottom})`);

    const editor = p.locator('#record-editor');
    await editor.locator('[data-scroll-viewport]').first().evaluate(el => { el.scrollTop = 0; });
    await editor.locator('header button:enabled').last().focus();
    const stops = [];
    let region = null;
    for (let index = 0; index < 3 && !region; index++) {
      await p.keyboard.press('Tab');
      const stop = await p.evaluate(() => {
        const el = document.activeElement;
        const style = getComputedStyle(el);
        const ring = (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) || (style.boxShadow && style.boxShadow !== 'none');
        const scrolls = el.scrollHeight > el.clientHeight + 10 && /(auto|scroll)/.test(style.overflowY);
        return { tag: el.tagName, role: el.getAttribute('role'), label: el.getAttribute('aria-label'), ring, scrolls };
      });
      stops.push(stop);
      if (stop.scrolls) region = stop;
    }
    check(Boolean(region), `Tab from editor actions reaches the scrolling form (${stops.map(stop => `${stop.tag}${stop.role ? `[${stop.role}]` : ''}`).join(' → ')})`);
    check(stops.every(stop => stop.ring), 'every Tab stop on the way shows a visible focus ring');
    const before = await p.evaluate(() => document.activeElement.scrollTop);
    await p.keyboard.press('PageDown');
    await p.waitForTimeout(400);
    const afterPageDown = await p.evaluate(() => document.activeElement.scrollTop);
    check(afterPageDown > before, `PageDown scrolls the form (${before} → ${afterPageDown})`);
    await p.keyboard.press('End');
    await p.waitForTimeout(400);
    const atEnd = await p.evaluate(() => { const el = document.activeElement; return el.scrollTop + el.clientHeight >= el.scrollHeight - 4; });
    check(Boolean(region) && atEnd, 'End scrolls the form to its end');
    await p.screenshot({ path: `${env.out}/loop4-editor-keyboard.png` });
    if (failures.length) throw new Error(`${failures.length} failed:\n${results.join('\n')}`);
    return { env: { cms: env.cms, api: env.api, tag: env.tag }, results };
  } catch (error) {
    if (failures.length && /failed:/.test(String(error.message))) throw error;
    throw new Error(`${error.message}\nafter:\n${results.join('\n')}`);
  } finally {
    if (fixture && headers) await page.request.delete(`${base}/${fixture.id}`, { headers }).catch(() => {});
    for (const ctx of contexts) await ctx.close().catch(() => {});
  }
}
