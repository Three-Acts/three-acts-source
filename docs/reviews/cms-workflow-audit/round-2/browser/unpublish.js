// Round-1 unpublish script (../../browser/unpublish.js), parameterised for
// round 2. Same checks: cancelling Unpublish keeps the public snapshot;
// confirming removes it from the real public content API.
// Isolation: the published record is a fixture Article category (created,
// queued and promoted with a collection-scoped publish, so no other queued
// record is touched) and is deleted afterwards. No deploy is requested.
// Configure with globalThis.CMS_AUDIT_ENV (see async-races.js).
async page => {
  const env = Object.assign({
    cms: 'http://localhost:5194',
    api: 'http://localhost:5195',
    out: '/Users/Craig/Developer/Projects/three-acts/output/playwright/cms-audit-r2/d-composition',
    tag: 'after',
    email: 'publish-check@example.test',
    password: 'audit-local'
  }, globalThis.CMS_AUDIT_ENV || page.cmsAuditEnv || {});
  const collectionId = 'article-categories';
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  page = await ctx.newPage();
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  const base = `${env.api}/api/cms/collections/${collectionId}/records`;
  const publicRecords = async () => (await (await page.request.get(`${env.api}/api/content/collections/${collectionId}/records`)).json()).data.records;
  let headers;
  let fixture;
  try {
    ({ headers } = await env.signIn(page, env));
    const name = `Unpublish fixture ${Date.now()}`;
    const created = await (await page.request.post(base, { headers, data: { values: { name, slug: `unpublish-fixture-${Date.now()}`, description: 'Round-2 unpublish fixture.' } } })).json();
    if (!created.ok) throw new Error(JSON.stringify(created));
    fixture = created.data;
    await page.request.post(`${env.api}/api/cms/collections/${collectionId}/status`, { headers, data: { recordIds: [fixture.id], publishStatus: 'queued_to_publish' } });
    const promoted = await (await page.request.post(`${env.api}/api/cms/publish`, { headers, data: { collectionId } })).json();
    if (!promoted.ok) throw new Error(JSON.stringify(promoted));
    check((await publicRecords()).some(record => record.id === fixture.id), 'fixture is on the public content API');

    await page.reload();
    await page.getByRole('button', { name: /^Article categories\s+\d+$/ }).click();
    await page.getByRole('gridcell', { name, exact: true }).click();
    await page.getByRole('button', { name: 'More actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Unpublish', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel', exact: true }).click();
    check((await publicRecords()).some(record => record.id === fixture.id), 'canceled unpublish keeps public snapshot');
    await page.getByRole('button', { name: 'More actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Unpublish', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Unpublish', exact: true }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('[role=status]')].some(el => el.textContent === 'Saved'));
    await page.getByText('Unpublished', { exact: true }).first().waitFor();
    check(!(await publicRecords()).some(record => record.id === fixture.id), 'confirmed unpublish removes the real public API record');
    await page.screenshot({ path: `${env.out}/${env.tag}-unpublished.png` });
    return { env: { cms: env.cms, api: env.api, tag: env.tag }, results };
  } finally {
    if (fixture && headers) await page.request.delete(`${base}/${fixture.id}`, { headers }).catch(() => {});
    await ctx.close();
  }
}
