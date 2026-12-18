// Round-2 slice D layout checks on the REST/file backend:
// - 1440×1000: record-list pane beside the editor — titles on one line (cut
//   off with an ellipsis, counted), each row's status described accessibly,
//   the open record has aria-current, and the editor's save/live state line.
// - 1024×768 (the narrowest supported width): open a record, no horizontal
//   scroll, header actions reachable, the publish menu opens inside the viewport.
// - focusing a field low in the form never scrolls the workspace itself.
// - prefers-reduced-motion: the editor's enter transition collapses.
// Read-only: opens records but never edits.
async page => {
  const env = Object.assign({
    cms: 'http://localhost:5194',
    api: 'http://localhost:5195',
    out: '/Users/Craig/Developer/Projects/three-acts/output/playwright/cms-audit-r2/d-composition',
    tag: 'after',
    email: 'layout-review@example.test',
    password: 'audit-local'
  }, globalThis.CMS_AUDIT_ENV || page.cmsAuditEnv || {});
  const browser = page.context().browser();
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  const writes = [];
  const login = async p => {
    p.on('request', request => { if (/\/api\/cms\//.test(request.url()) && request.method() !== 'GET') writes.push(`${request.method()} ${request.url()}`); });
    await env.signIn(p, { email: env.email, password: env.password });
    await env.openCollection(p, 'Articles');
  };
  const metrics = {};

  // Desktop: list pane legibility.
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  try {
    const p = await desktop.newPage();
    await login(p);
    await p.getByRole('gridcell', { name: 'Getting the most out of Field', exact: true }).click();
    const list = p.getByRole('list', { name: 'Articles records', exact: true });
    await list.waitFor();
    const pane = await list.evaluate(ul => {
      const rows = [...ul.querySelectorAll('button')];
      // The title is the row's first span (the status badge follows it).
      const titles = rows.map(row => row.querySelector('span'));
      return {
        paneWidth: Math.round(ul.getBoundingClientRect().width),
        rows: rows.length,
        cut: titles.filter(title => title.scrollWidth > title.clientWidth + 1).length,
        wrapped: titles.filter(title => title.getBoundingClientRect().height > 20).length,
        ellipsis: titles.filter(title => getComputedStyle(title).textOverflow === 'ellipsis' && getComputedStyle(title).whiteSpace === 'nowrap').length,
        described: rows.filter(row => {
          const id = row.getAttribute('aria-describedby');
          const label = id && document.getElementById(id)?.textContent;
          // Wording is the status slice's (statusSummary); any non-empty status text counts.
          return Boolean(label && label.trim().length > 0);
        }).length,
        current: rows.filter(row => row.getAttribute('aria-current') === 'true').map(row => row.textContent)
      };
    });
    metrics.listPane = pane;
    check(pane.described === pane.rows, `every row's status has an accessible description (${pane.described}/${pane.rows})`);
    check(pane.current.length === 1 && pane.current[0] === 'Getting the most out of Field', 'the open record has aria-current');
    // Titles used to wrap to a two-line clamp (at most 15% cut off). Since 4d7e6de
    // ("keep row titles on one line", Figma's RecordListPane / Item) they stay on one
    // line and end in an ellipsis, so the check is now: one line each, a cut-off title
    // ends in an ellipsis, and the full title stays the row's accessible name (below).
    check(pane.wrapped === 0 && pane.ellipsis === pane.rows, `titles stay on one line with an ellipsis: ${pane.rows - pane.cut}/${pane.rows} shown in full, ${pane.cut} cut off, none wrap at ${pane.paneWidth}px`);
    check(await p.getByRole('button', { name: 'Getting the most out of Field', exact: true }).count() === 1, 'row accessible name stays the title (status is a description)');
    await p.screenshot({ path: `${env.out}/${env.tag}-list-pane-1440.png` });
    // Focusing the lowest field scrolls only the editor body, never the workspace.
    await p.getByRole('textbox', { name: 'SEO description', exact: true }).click();
    await p.waitForTimeout(300);
    const shift = await p.evaluate(() => ({ main: document.querySelector('main').scrollTop, html: document.documentElement.scrollTop, header: Math.round(document.querySelector('header').getBoundingClientRect().top) }));
    metrics.focusShift = shift;
    check(shift.main === 0 && shift.html === 0 && shift.header === 0, `focusing a low field keeps the workspace in place (${JSON.stringify(shift)})`);
    await p.screenshot({ path: `${env.out}/${env.tag}-focus-no-page-shift.png` });
  } finally {
    await desktop.close();
  }

  // Narrowest supported width: editor at 1024×768.
  // These checks ran at 390×844 until 7f20f4d ("Replace narrow layouts with a
  // minimum-width barrier…") removed the compact editor on purpose: below 1024px
  // the CMS shows a barrier instead (minimum-width.js). The same checks now run
  // at 1024px, the narrowest width the editor is laid out for.
  const narrow = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  try {
    const p = await narrow.newPage();
    await login(p);
    await p.getByRole('row').filter({ has: p.getByRole('gridcell', { name: 'Getting the most out of Field', exact: true }) }).click();
    await p.getByRole('textbox', { name: 'Title', exact: true }).waitFor();
    const overflow = await p.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, width: window.innerWidth }));
    metrics.narrow = overflow;
    check(overflow.scrollWidth <= overflow.width, `no horizontal scroll at 1024px (${overflow.scrollWidth}px)`);
    const menu = p.getByRole('button', { name: 'More actions', exact: true });
    check(await menu.isVisible(), 'publish actions reachable in the header at 1024px');
    const status = p.locator('[role="status"]').filter({ hasText: /^Saved$/ });
    check(await status.count() === 1, 'save state visible at 1024px');
    await p.screenshot({ path: `${env.out}/${env.tag}-editor-1024.png` });
    await menu.click();
    const popup = p.getByRole('menu');
    await popup.waitFor();
    const box = await popup.boundingBox();
    check(box && box.x >= 0 && box.x + box.width <= 1024 && box.y >= 0 && box.y + box.height <= 768, 'publish menu opens inside the viewport');
    await p.screenshot({ path: `${env.out}/${env.tag}-editor-1024-menu.png` });
    await p.keyboard.press('Escape');
  } finally {
    await narrow.close();
  }

  // Reduced motion: the editor's enter transition collapses (global reduced-motion rule).
  const reduced = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  try {
    const p = await reduced.newPage();
    await login(p);
    await p.getByRole('gridcell', { name: 'Getting the most out of Field', exact: true }).click();
    const editor = p.getByRole('region', { name: 'Getting the most out of Field editor', exact: true });
    await editor.waitFor();
    const duration = await editor.evaluate(el => getComputedStyle(el).transitionDuration);
    metrics.reducedMotionTransition = duration;
    check(duration.split(',').every(value => parseFloat(value) <= 0.001), `reduced motion: editor transition is ${duration}`);
  } finally {
    await reduced.close();
  }
  const normal = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  try {
    const p = await normal.newPage();
    await login(p);
    await p.getByRole('gridcell', { name: 'Getting the most out of Field', exact: true }).click();
    const editor = p.getByRole('region', { name: 'Getting the most out of Field editor', exact: true });
    await editor.waitFor();
    const style = await editor.evaluate(el => ({ property: getComputedStyle(el).transitionProperty, duration: getComputedStyle(el).transitionDuration }));
    metrics.motion = style;
    check(/opacity/.test(style.property) && /translate/.test(style.property) && style.duration.split(',').every(value => parseFloat(value) <= 0.2), `editor open motion is transform/opacity only, ≤200ms (${style.property} ${style.duration})`);
  } finally {
    await normal.close();
  }
  check(writes.length === 0, `opening records wrote nothing (${writes.length})`);
  return { env: { cms: env.cms, api: env.api, tag: env.tag }, results, metrics };
}
