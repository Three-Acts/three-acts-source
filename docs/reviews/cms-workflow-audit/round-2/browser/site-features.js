// Source reads feature availability through the selected site's REST connection.
// Only the feature response is intercepted. Sign-in and content use the local API.
async page => {
  const env = globalThis.CMS_AUDIT_ENV || page.cmsAuditEnv;
  const context = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
  const editor = await context.newPage();
  const results = [];
  const requests = [];
  const full = { ok: true, data: { features: ['auth', 'commerce', 'forms'] } };
  const formsOnly = { ok: true, data: { features: ['forms'] } };
  let response = { status: 200, json: full };
  const siteNav = editor.getByRole('navigation', { name: 'Site', exact: true });
  const area = name => siteNav.getByRole('button', { name, exact: true });
  const retry = editor.getByRole('button', { name: /^(try again|retry)$/i });
  const check = (condition, message) => {
    if (!condition) throw new Error(message);
    results.push(`PASS ${message}`);
  };
  const current = async name => {
    await area(name).and(editor.locator('[aria-current="page"]')).waitFor();
    results.push(`PASS ${name} is the current site area`);
  };
  const open = async (scenario, hash = '') => {
    const url = new URL(env.cms);
    // Force a fresh document when changing the site's feature response between checks.
    url.searchParams.set('feature-check', scenario);
    url.hash = hash;
    await editor.goto(url.toString());
  };
  await editor.route('**/api/site/features', async route => {
    const headers = await route.request().allHeaders();
    requests.push({ workspace: headers['x-workspace'], site: headers['x-site'] });
    await route.fulfill(response);
  });

  try {
    await env.signIn(editor);
    await area('Forms').waitFor();
    check(await area('Ecommerce').isVisible() && await area('People').isVisible(), 'the full configuration opens all site areas');
    const siteSlug = decodeURIComponent(new URL(env.cms).pathname.split('/').filter(Boolean).at(-1));
    check(requests.length > 0 && requests.every(request => request.workspace && request.site === siteSlug), 'the feature request carries the selected workspace and site');

    response = { status: 200, json: formsOnly };
    await open('forms-only', 'ecommerce');
    await current('CMS');
    await editor.waitForURL(url => url.hash === '');
    results.push('PASS a disabled commerce deep link is cleared');
    check(await area('Forms').isVisible(), 'Forms stays available when enabled');
    check(await area('Ecommerce').count() === 0 && await area('People').count() === 0, 'the forms-only configuration hides Ecommerce and People');
    await area('Forms').focus();
    await editor.keyboard.press('Enter');
    await current('Forms');
    await editor.waitForURL(url => url.hash === '#forms');
    await editor.screenshot({ path: `${env.out}/${env.tag}-site-features-forms.png` });

    response = { status: 200, json: full };
    await open('full', 'ecommerce');
    await current('Ecommerce');
    check(await area('People').isVisible(), 'returning to a full configuration restores People');

    response = { status: 200, json: { ok: true, data: { ...full.data, managesShopAccounts: false } } };
    await open('project-portal', 'people');
    await current('CMS');
    check(await area('People').count() === 0 && await area('Ecommerce').isVisible(), 'a project portal never exposes the owning site’s People panel');

    const seoSetting = editor.locator('[data-settings-field="allowIndexing"]');
    const analyticsProvider = editor.locator('[data-settings-field="analyticsProvider"]');
    response = { status: 200, json: { ok: true, data: { features: ['forms'], managesAnalytics: false } } };
    await open('analytics-disabled', 'settings/analytics');
    await seoSetting.waitFor();
    check(await analyticsProvider.count() === 0, 'a site with analytics disabled keeps SEO but hides its provider setting');

    response = { status: 200, json: { ok: true, data: { features: ['analytics'] } } };
    await open('analytics-enabled', 'settings/analytics');
    await seoSetting.waitFor();
    await analyticsProvider.waitFor();
    check(await analyticsProvider.isVisible(), 'an analytics-enabled site shows the published provider controls');

    response = { status: 404, json: { ok: false, error: { code: 'not_found', message: 'API route not found.' } } };
    await open('legacy', 'people');
    await current('People');
    check(await area('Ecommerce').isVisible(), 'a legacy API keeps the previously available site areas');

    response = { status: 404, contentType: 'text/plain', body: 'Not found' };
    await open('legacy-text', 'people');
    await current('People');
    check(await area('Ecommerce').isVisible(), 'a legacy text 404 keeps the previously available site areas');

    response = { status: 503, json: { ok: false, error: { code: 'features_unconfigured', message: 'The feature settings could not be loaded.' } } };
    await open('unavailable', 'people');
    await editor.getByRole('heading', { name: 'Could not open this site', exact: true }).waitFor();
    await retry.waitFor();
    check(await area('People').count() === 0, 'a feature loading error keeps optional areas closed');
    await editor.screenshot({ path: `${env.out}/${env.tag}-site-features-retry.png` });
    response = { status: 200, json: formsOnly };
    await retry.click();
    await current('CMS');
    check(await area('Forms').isVisible() && await area('People').count() === 0, 'retry loads the configured areas without reopening the disabled deep link');
  } finally {
    await context.close();
  }
  return { results };
}
