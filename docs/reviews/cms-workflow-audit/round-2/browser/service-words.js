// Where the API refuses in words written for the person (the hosting token, the GitHub
// connection, private files, password links), Source shows those words and not its
// record wording. Every refusal is made in the browser.
async page => {
  const env = page.cmsAuditEnv;
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(`${message}\nafter:\n${results.join('\n')}`); results.push(`PASS ${message}`); };
  const refusal = (status, code, message) => route => route.fulfill({ status, json: { ok: false, error: { code, message } } });
  const shows = async (locator, message) => {
    await locator.first().waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});
    check(await locator.count() > 0, message);
  };
  const withPage = async run => {
    const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
    const p = await ctx.newPage();
    p.setDefaultTimeout(30000);
    try {
      await run(p);
    } finally {
      await ctx.close();
    }
  };

  await withPage(async p => {
    const token = 'Vercel refused the request. Ask your agency to check the site’s Vercel token.';
    const github = 'Check this project’s GitHub connection in Vercel.';
    await env.stubPublishing(p, { versionedStaging: true });
    await p.route('**/api/cms/publishing/**/domains', refusal(403, 'forbidden', token));
    await p.route('**/api/cms/publishing/**/branches', refusal(503, 'unavailable', github));
    await env.signIn(p);
    await env.openSection(p, 'Settings');
    await p.getByRole('navigation', { name: 'Settings sections', exact: true }).getByRole('button', { name: 'Publishing', exact: true }).click();
    await shows(p.getByText(github), 'a branch list that can’t be read says which connection to check');
    await p.getByRole('button', { name: 'Add domain to Staging', exact: true }).click();
    await p.getByRole('textbox', { name: 'New Staging domain', exact: true }).fill('new.example.test');
    await p.getByRole('textbox', { name: 'New Staging domain', exact: true }).press('Enter');
    await shows(env.toast(p, token), 'a refused hosting token is named');
    await p.unroute('**/api/cms/publishing/**/domains');
    const added = { connected: true, rebuild: true, stagingUrl: 'https://new.example.test', status: 'none', lastPublish: null, domains: [], destinations: { staging: 'https://new.example.test', production: null } };
    await p.route('**/api/cms/publishing/**/domains', route => route.fulfill({ json: { ok: true, data: added } }));
    await p.getByRole('textbox', { name: 'New Staging domain', exact: true }).press('Enter');
    await env.toast(p, token).first().waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
    check(await env.toast(p, token).count() === 0, 'and the refusal goes once the domain is added');
  });

  await withPage(async p => {
    const lost = 'You no longer have access to private files.';
    await p.route(/\/api\/cms\/media\/private(\?|$)/, route => route.request().url().includes('availability')
      ? route.fulfill({ json: { ok: true, data: { available: true, assets: [], cursor: null } } })
      : refusal(403, 'forbidden', lost)(route));
    await env.signIn(p);
    await env.openSection(p, 'Assets');
    await p.getByRole('navigation', { name: 'Assets', exact: true }).getByRole('button', { name: 'Private files', exact: true }).click();
    await shows(p.getByText(lost), 'a refused private file list says so in the API’s words');
  });

  const administrator = 'Contact your workspace administrator to reset your editor password.';
  await withPage(async p => {
    await p.route('**/api/auth/editor-recovery**', refusal(503, 'recovery_unavailable', administrator));
    await p.goto(env.cms);
    await p.getByRole('button', { name: 'Forgot password?', exact: true }).click();
    await p.getByRole('textbox', { name: 'Editor email' }).fill('suite@example.test');
    await p.getByRole('button', { name: 'Email me a reset link', exact: true }).click();
    await shows(p.getByRole('alert').filter({ hasText: administrator }), 'a site that can’t email reset links says who to ask');
  });

  await withPage(async p => {
    const short = 'Use a password of at least 12 characters.';
    await p.route('**/api/auth/editor-password', refusal(400, 'invalid_password', short));
    await p.goto(new URL('/editor-password#token=not-a-real-token', env.cms).toString());
    await p.getByLabel(/^New password/).fill('audit-local-password');
    await p.getByLabel(/^Confirm password/).fill('audit-local-password');
    await p.getByRole('button', { name: /password/i }).first().click();
    await shows(p.getByRole('alert').filter({ hasText: short }), 'a refused new password says why');
  });
  // A crash is never shown in its own words.
  const crash = refusal(500, 'internal_server_error', 'Boom at line 3');
  await withPage(async p => {
    await p.route(/\/api\/cms\/media\/private(\?|$)/, route => route.request().url().includes('availability')
      ? route.fulfill({ json: { ok: true, data: { available: true, assets: [], cursor: null } } })
      : crash(route));
    await env.signIn(p);
    await env.openSection(p, 'Assets');
    await p.getByRole('navigation', { name: 'Assets', exact: true }).getByRole('button', { name: 'Private files', exact: true }).click();
    await shows(p.getByText('Something went wrong on the server. Try again shortly.'), 'a crashed private file list is put plainly');
  });
  await withPage(async p => {
    await p.route('**/api/auth/editor-recovery**', crash);
    await p.goto(env.cms);
    await p.getByRole('button', { name: 'Forgot password?', exact: true }).click();
    await p.getByRole('textbox', { name: 'Editor email' }).fill('suite@example.test');
    await p.getByRole('button', { name: 'Email me a reset link', exact: true }).click();
    await shows(p.getByRole('alert').filter({ hasText: 'Password reset isn’t working right now. Try again shortly.' }), 'a crashed password reset is put plainly');
  });
  await withPage(async p => {
    await p.route('**/api/auth/editor-password', crash);
    await p.goto(new URL('/editor-password#token=not-a-real-token', env.cms).toString());
    await p.getByLabel(/^New password/).fill('audit-local-password');
    await p.getByLabel(/^Confirm password/).fill('audit-local-password');
    await p.getByRole('button', { name: /password/i }).first().click();
    await shows(p.getByRole('alert').filter({ hasText: 'Saving your password isn’t working right now. Try again shortly.' }), 'a crashed password save is put plainly');
  });
  return results.join('\n');
}
