// Editor guards: pending and composing tags, focus after the slug suggestion,
// uploads inside lists, the warning before closing during an upload, the image
// check in the library and settings, toast spacing and punctuation, and typing
// after signing in again.
// Isolation: creates draft composer examples, an article category and an
// article, and deletes them. No asset or setting is kept.
async page => {
  const env = page.cmsAuditEnv ?? globalThis.CMS_AUDIT_ENV;
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  page = await ctx.newPage();
  const results = [];
  const check = (condition, message) => { results.push(`${condition ? 'PASS' : 'FAIL'} ${message}`); };
  const records = (collection) => `${env.api}/api/cms/collections/${collection}/records`;
  const made = [];
  let headers;
  const get = async (collection, id) => (await (await page.request.get(`${records(collection)}/${id}`, { headers })).json()).data;
  const create = async (collection, values) => {
    const body = await (await page.request.post(records(collection), { headers, data: { values } })).json();
    if (!body.ok) throw new Error(JSON.stringify(body));
    made.push([collection, body.data.id]);
    return body.data;
  };
  const until = async (probe) => {
    for (let attempt = 0; attempt < 50; attempt++) {
      if (await probe()) return true;
      await page.waitForTimeout(200);
    }
    return false;
  };
  const warns = () => page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  const png = { name: 'dot.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNg+M/wHwAFAAH/ROXdPgAAAABJRU5ErkJggg==', 'base64') };
  const notAnImage = { name: 'renamed.png', mimeType: 'image/png', buffer: Buffer.from('just some text') };
  const refused = () => page.getByText('can’t be shown as an image', { exact: false }).first().waitFor({ timeout: 8000 }).then(() => true, () => false);
  const dismiss = async () => {
    for (const button of await page.getByRole('button', { name: 'Dismiss notification', includeHidden: true }).all()) await button.click({ force: true }).catch(() => {});
    await page.locator('[data-cms-toast]').first().waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  };

  try {
    ({ headers } = await env.signIn(page, env));
    const stamp = Date.now();
    // No shipped list or group takes uploads: serve one that does, as a site's own registry would.
    await page.route(/\/api\/cms\/collections(\?.*)?$/, async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      body.data.find((collection) => collection.id === 'composer-examples')?.fields.find((field) => field.key === 'testimonial')
        ?.fields.push({ key: 'photo', label: 'Photo', type: 'image', bucket: 'cms-assets', accept: 'image/*' });
      await route.fulfill({ response, json: body });
    });
    let release = () => {};
    let held = Promise.resolve();
    const hold = () => { held = new Promise((resolve) => { release = resolve; }); };
    await page.route('**/assets/**', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      const request = route.request().postDataJSON();
      if (request?.mode === 'prepare') return route.fulfill({ json: { ok: true, data: { mode: 'inline' } } });
      await held;
      return route.fulfill({ json: { ok: true, data: { path: 'x', url: '/api/uploads/guard-dot.png', fileName: request?.fileName ?? 'dot.png', size: 70 } } });
    });
    const saves = [];
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.postData()?.includes('guard-dot.png')) saves.push(request.url());
    });

    const source = (await (await page.request.get(records('composer-examples'), { headers })).json()).data.records[0].values;
    const first = await create('composer-examples', { ...source, title: `Guard one ${stamp}`, slug: `guard-one-${stamp}` });
    await create('composer-examples', { ...source, title: `Guard two ${stamp}`, slug: `guard-two-${stamp}` });
    await page.reload();
    await env.openCollection(page, 'Composer examples');
    const open = async (title) => {
      await page.getByRole('searchbox', { name: 'Search records', exact: true }).fill(title);
      await page.getByRole('gridcell', { name: title, exact: true }).click();
    };
    const back = () => page.getByRole('button', { name: 'Back to table', exact: true }).first().click();

    // Uploads inside a group.
    await open(`Guard one ${stamp}`);
    const group = page.locator('[data-list-field]').filter({ hasText: 'Profile link' }).first();
    await group.scrollIntoViewIfNeeded();
    check(!(await warns()), 'an untouched item closes without a warning');
    hold();
    await group.locator('input[type=file]').first().setInputFiles(png);
    await page.getByText('Uploading…').first().waitFor({ timeout: 5000 });
    check(await warns(), 'closing during an upload inside a group asks first');
    await back();
    await page.waitForTimeout(800);
    check(await page.getByRole('textbox', { name: 'Title', exact: true }).count() === 1, 'leaving waits for the upload inside a group');
    release();
    check(await until(() => saves.some((url) => url.includes(first.id))), 'the image uploaded inside a group is saved to its item');

    // A top-level upload.
    await open(`Guard two ${stamp}`);
    hold();
    await page.locator('#record-editor input[type=file]').first().setInputFiles(png);
    await page.getByText('Uploading…').first().waitFor({ timeout: 5000 });
    check(await warns(), 'closing during a top-level upload asks first');
    release();
    await page.getByText('Saved', { exact: true }).first().waitFor();

    // Focus stays on the slug after taking the suggestion; composing keys don't make tags.
    const category = await create('article-categories', { name: `Guard ${stamp}`, slug: `guard-${stamp}`, description: '' });
    await back();
    await page.reload();
    await env.openCollection(page, 'Article categories');
    await open(`Guard ${stamp}`);
    const slug = page.getByRole('textbox', { name: 'Slug', exact: true });
    await slug.fill(`a/b-${stamp}`);
    await page.getByRole('button', { name: `Use “a-b-${stamp}”`, exact: true }).press('Enter');
    check(await slug.evaluate((input) => input === document.activeElement), 'focus stays on the slug after using the suggestion');

    // The sign-in dialog leaves the field able to take typing.
    let expired = true;
    await page.route(`**/records/${category.id}*`, async (route) => {
      if (route.request().method() === 'PUT' && expired) return route.fulfill({ status: 401, json: { ok: false, error: { code: 'unauthorized', message: 'Sign in again.' } } });
      return route.continue();
    });
    const description = page.getByRole('textbox', { name: 'Description', exact: true });
    await description.click();
    await page.keyboard.type('Before.');
    await page.getByRole('textbox', { name: 'Email', exact: true }).waitFor({ timeout: 10000 });
    expired = false;
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill('suite@example.test');
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill('audit-local');
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await page.getByRole('textbox', { name: 'Email', exact: true }).waitFor({ state: 'detached' });
    await page.waitForTimeout(300);
    await page.keyboard.type(' After.');
    check(await until(async () => (await get('article-categories', category.id)).values.description === 'Before. After.'), 'typing carries on in the same field after signing in again');

    // Pending tags are saved by Ctrl+S; input-method keys are left alone.
    await back();
    await env.openCollection(page, 'Articles');
    await page.getByRole('searchbox', { name: 'Search records', exact: true }).fill('');
    const article = (await (await page.request.get(records('articles'), { headers })).json()).data.records[0];
    const copy = await create('articles', { ...article.values, title: `Guard article ${stamp}`, slug: `guard-article-${stamp}`, previousSlugs: '' });
    await page.reload();
    await env.openCollection(page, 'Articles');
    await open(`Guard article ${stamp}`);
    const tags = page.locator('#record-editor').getByRole('textbox', { name: /Tags/ });
    await tags.fill('composing');
    await tags.evaluate((input) => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })));
    check(await tags.inputValue() === 'composing', 'Enter while an input method is composing adds nothing');
    await tags.fill(`pending${stamp}`);
    await tags.press('ControlOrMeta+s');
    check(await until(async () => String((await get('articles', copy.id)).values.tags).includes(`pending${stamp}`)), 'Ctrl+S saves a tag still being typed');

    // A refused status change reads as two sentences, and the toast leaves the last controls reachable.
    await page.route(`**/collections/articles/records/${copy.id}*`, (route) => route.request().method() === 'PUT' && route.request().postData()?.includes('queued_to_publish')
      ? route.fulfill({ status: 422, json: { ok: false, error: { code: 'validation', message: 'Not ready yet' } } })
      : route.continue());
    await dismiss();
    await page.getByRole('button', { name: 'Queue to publish', exact: true }).click();
    check(await page.getByText('Not ready yet. The content is saved.', { exact: false }).first().waitFor({ timeout: 8000 }).then(() => true, () => false), 'the reason ends before the saved notice');
    const room = await page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('#record-editor *')].map((element) => parseFloat(getComputedStyle(element).paddingBottom))));
    check(room >= 170, `a toast leaves room below the editor (${room}px)`);
    await dismiss();

    // Files that only claim to be images are refused in the library and in settings.
    await back();
    await env.openSection(page, 'Assets');
    await page.locator('input[type=file]').first().setInputFiles(notAnImage);
    check(await refused(), 'the asset library refuses a renamed file');
    check(await page.getByRole('button', { name: 'Try again' }).count() === 0, 'a file that can never be sent has no Try again');
    await dismiss();
    hold();
    await page.locator('input[type=file]').first().setInputFiles(png);
    await page.getByText('Uploading…').first().waitFor({ timeout: 5000 });
    check(await warns(), 'closing during a library upload asks first');
    // Refused after release, so nothing is added to the library.
    await page.route('**/collections/media-library/records', (route) => route.request().method() === 'POST'
      ? route.fulfill({ status: 422, json: { ok: false, error: { code: 'validation', message: 'Not kept.' } } })
      : route.continue());
    release();
    await dismiss();
    await env.openSection(page, 'Settings');
    const sections = page.getByRole('navigation', { name: 'Settings sections', exact: true });
    await sections.getByRole('button').first().waitFor();
    let tried = false;
    for (const section of await sections.getByRole('button').all()) {
      await section.click();
      await page.waitForTimeout(400);
      const input = page.locator('input[type=file][accept*="image"]').first();
      if (await input.count() === 0) continue;
      await input.setInputFiles(notAnImage);
      tried = true;
      break;
    }
    check(tried && await refused(), 'site settings refuse a renamed file');
    hold();
    await page.locator('input[type=file][accept*="image"]').first().setInputFiles(png);
    await page.waitForTimeout(500);
    check(await warns(), 'closing during a settings upload asks first');
    release();

    return { results };
  } finally {
    for (const [collection, id] of made) await page.request.delete(`${records(collection)}/${id}`, { headers }).catch(() => {});
    await ctx.close();
  }
}
