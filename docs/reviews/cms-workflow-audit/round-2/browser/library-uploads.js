// The media library: a file is uploaded; refusals say why and offer Try again
// only when it can work; closing the tab mid-upload asks first; and a retry
// from the message still shows its file after leaving Assets and coming back.
async page => {
  const env = page.cmsAuditEnv;
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpA2QAAAABJRU5ErkJggg==', 'base64');
  const run = Date.now().toString(36);
  const upload = '**/api/cms/collections/media-library/assets/file';
  const names = [];
  let headers;
  const file = (label, buffer = png) => {
    const name = `suite-${label}-${run}.png`;
    names.push(name);
    return { name, mimeType: 'image/png', buffer };
  };
  const input = page.locator('input[type="file"][multiple]');
  const card = name => page.getByRole('list', { name: 'All assets', exact: true }).getByRole('button', { name: new RegExp(`^${name}`) });
  const refuse = (status, code, message) => page.route(upload, route => route.fulfill({ status, json: { ok: false, error: { code, message } } }));
  // True when the page would ask before closing.
  const asksBeforeClosing = () => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  const openAssets = async () => {
    await env.openSection(page, 'Assets');
    await page.getByRole('list', { name: 'All assets', exact: true }).waitFor();
  };
  try {
    ({ headers } = await env.signIn(page));
    await openAssets();

    const first = file('one');
    let release;
    const held = new Promise(resolve => { release = resolve; });
    await page.route(upload, async route => { await held; await route.continue(); });
    await input.setInputFiles(first);
    await page.getByText('Uploading…', { exact: true }).waitFor();
    check(await asksBeforeClosing(), 'closing the tab during an upload asks first');
    release();
    await card(first.name).waitFor();
    await env.toast(page, `${first.name} uploaded`).first().waitFor();
    check(!(await asksBeforeClosing()), 'and stops asking once it has landed');
    await page.unroute(upload);

    const empty = file('empty', Buffer.alloc(0));
    let sent = 0;
    const count = request => { if (request.url().endsWith('/assets/file')) sent += 1; };
    page.on('request', count);
    await input.setInputFiles(empty);
    await env.toast(page, `${empty.name} is empty. Choose another file.`).waitFor();
    check(sent === 0, 'an empty file is refused before anything is sent');
    page.off('request', count);

    const unwanted = file('refused');
    await refuse(400, 'validation', 'File exceeds the 4 MiB upload limit.');
    await input.setInputFiles(unwanted);
    const refusal = env.toast(page, { title: `${unwanted.name} didn’t upload` });
    await refusal.waitFor();
    check((await refusal.innerText()).includes('File exceeds the 4 MiB upload limit.') &&
      await env.toastButton(page, unwanted.name, 'Try again').count() === 0, 'a refused file says why and offers no Try again');
    await env.toastButton(page, unwanted.name, 'Dismiss notification').click();
    await refusal.waitFor({ state: 'detached' });
    await page.unroute(upload);

    const storage = file('storage');
    await refuse(503, 'unavailable', 'Cloudflare R2 is not configured. Set the account ID, bucket, and R2 credentials.');
    await input.setInputFiles(storage);
    const unavailable = env.toast(page, { title: `${storage.name} didn’t upload` });
    await unavailable.waitFor();
    const words = await unavailable.innerText();
    check(words.includes('Uploads aren’t available right now') && !/connection|R2/.test(words), 'a server that answered is not called a dropped connection');
    await env.toastButton(page, storage.name, 'Dismiss notification').click();
    await unavailable.waitFor({ state: 'detached' });
    await page.unroute(upload);

    const later = file('later');
    await page.route(upload, route => route.abort('connectionfailed'));
    await input.setInputFiles(later);
    const dropped = env.toast(page, 'The connection dropped before it finished.');
    await dropped.waitFor();
    check(true, 'no answer at all is a dropped connection');
    await env.openSection(page, 'CMS');
    await page.unroute(upload);
    await openAssets();
    await env.toastButton(page, later.name, 'Try again').click();
    await card(later.name).waitFor();
    check(true, 'a retry after coming back shows the file in the grid');
    await page.screenshot({ path: `${env.out}/library-uploads.png` });
    return { results };
  } finally {
    if (headers) {
      const base = `${env.api}/api/cms/collections/media-library/records`;
      const records = (await (await page.request.get(base, { headers })).json()).data.records;
      for (const record of records.filter(record => names.some(name => JSON.stringify(record.values).includes(name)))) {
        await page.request.delete(`${base}/${record.id}`, { headers });
      }
    }
    await ctx.close();
  }
}
