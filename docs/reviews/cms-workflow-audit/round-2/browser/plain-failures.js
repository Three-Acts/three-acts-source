// What people read when something goes wrong: signing in with no server, a
// session that ended mid-save, and search settings an earlier version saved,
// which stay editable and show in the preview.
async page => {
  const env = page.cmsAuditEnv;
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  const base = `${env.api}/api/cms/collections/page-settings/records`;
  let headers;
  let original;
  const current = async () => (await (await page.request.get(`${base}/${original.id}`, { headers })).json()).data;
  const store = async values => {
    const record = await current();
    const response = await page.request.put(`${base}/${record.id}`, { headers, data: { expectedModifiedAt: record.modifiedAt, record: { ...record, publishStatus: 'draft', values } } });
    if (!response.ok()) throw new Error(`could not prepare the page: ${await response.text()}`);
  };
  try {
    await page.goto(env.cms);
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill('suite@example.test');
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill('audit-local');
    const login = page.getByRole('button', { name: 'Log in', exact: true });
    await page.route('**/api/auth/sign-in', route => route.abort('connectionfailed'));
    await login.click();
    await page.getByRole('alert').filter({ hasText: 'Couldn’t reach the server. Check your connection and try again.' }).waitFor();
    check(true, 'signing in with no server says so plainly');
    await page.unroute('**/api/auth/sign-in');
    await page.route('**/api/auth/sign-in', route => route.fulfill({ status: 500, body: '<html>broken</html>' }));
    await login.click();
    await page.getByRole('alert').filter({ hasText: 'Sign-in isn’t working right now. Try again shortly.' }).waitFor();
    check(true, 'a crashed server is not quoted to the person');
    await page.unroute('**/api/auth/sign-in');

    ({ headers } = await env.signIn(page));
    const pages = (await (await page.request.get(base, { headers })).json()).data.records;
    original = pages.find(record => record.values.pageName === 'About') ?? pages[0];
    await store({ ...original.values, metaTitle: '', metaDescription: 'Suite description.', searchTitle: 'Saved by an earlier version', searchDescription: '' });
    await env.openSection(page, 'Pages');
    await page.getByRole('navigation', { name: 'Pages', exact: true }).getByRole('button', { name: original.values.pageName, exact: true }).click();
    const settings = page.getByRole('region', { name: `${original.values.pageName} settings`, exact: true });
    const old = settings.getByRole('textbox', { name: 'Older search title', exact: true });
    await old.waitFor();
    check(await settings.getByRole('textbox', { name: 'Older search description', exact: true }).count() === 0, 'only old values that exist get a field');
    const preview = settings.getByRole('figure', { name: 'Search result preview', exact: true });
    check((await preview.innerText()).includes('Saved by an earlier version'), 'the preview uses it, as the website does');
    await old.fill('');
    await preview.getByText('Saved by an earlier version').waitFor({ state: 'detached' });
    check(await old.isVisible(), 'clearing it takes it out of the preview, and the field stays until saved');

    await page.route('**/api/cms/collections/page-settings/records/*', route => route.request().method() === 'PUT'
      ? route.fulfill({ status: 401, json: { ok: false, error: { code: 'unauthorized', message: 'Sign in to continue.' } } })
      : route.continue());
    await settings.getByRole('button', { name: 'Save', exact: true }).click();
    await env.toast(page, 'Your session ended. Sign in again, then try once more.').waitFor();
    check(true, 'an ended session asks the person to sign in again');
    await page.screenshot({ path: `${env.out}/plain-failures.png` });
    return { results };
  } finally {
    if (headers && original) await store(original.values).catch(() => undefined);
    await ctx.close();
  }
}
