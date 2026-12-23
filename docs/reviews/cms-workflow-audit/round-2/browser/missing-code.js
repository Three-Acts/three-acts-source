// Code that can't be fetched (an open tab after a new release) costs only the
// part that needed it: the rest of the screen stays, what is typed stays, and
// reloading is offered, never forced. Read-only: the failures are made in the browser.
async page => {
  const env = Object.assign({ cms: 'http://localhost:5194', email: 'missing-code@example.test', password: 'audit-local' }, globalThis.CMS_AUDIT_ENV || page.cmsAuditEnv || {});
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(`${message}\nafter:\n${results.join('\n')}`); results.push(`PASS ${message}`); };
  // The dev server's module or the build's hashed chunk.
  for (const part of [/\/editor-pane(\.tsx|-[\w-]+\.js)/, /\/rich-text-editor(\.tsx|-[\w-]+\.js)/]) {
    const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
    const p = await ctx.newPage();
    try {
      await p.route(part, route => route.abort());
      await env.signIn(p, { email: env.email, password: env.password });
      const grid = await env.openCollection(p, 'Articles');
      await p.evaluate(() => { window.cmsStayed = true; });
      await grid.getByRole('row').nth(1).click();
      const failed = p.getByRole('alert').filter({ hasText: 'Something went wrong here' }).first();
      await failed.waitFor({ timeout: 60000 });
      check(await p.getByRole('navigation', { name: 'Site', exact: true }).isVisible(), `${part.source}: the rest of the CMS stays`);
      check(await failed.getByRole('button', { name: 'Reload', exact: true }).isVisible(), `${part.source}: reloading is offered`);
      check(await p.evaluate(() => window.cmsStayed === true), `${part.source}: and not done by itself`);
      if (part.source.includes('rich-text')) check(await p.getByRole('textbox', { name: /^Title/ }).isVisible(), `${part.source}: the other fields stay editable`);
    } finally {
      await ctx.close();
    }
  }
  return { results };
}
