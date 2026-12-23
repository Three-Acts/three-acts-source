// The agency dashboard and a workspace's members, on Source's sample data (env.mock):
// new workspace → new site → a site with no website doesn't claim to be live;
// invite a member → the invitation is listed → revoke it; accept another by its link.
async page => {
  const env = page.cmsAuditEnv;
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  try {
    await env.signInMock(page);
    await page.getByRole('button', { name: 'New workspace', exact: true }).click();
    const workspaceDialog = page.getByRole('dialog', { name: /New workspace/ });
    await workspaceDialog.getByRole('textbox', { name: /name/i }).first().fill('Suite Studio');
    await workspaceDialog.getByRole('button', { name: /^Create/ }).click();
    await page.waitForURL('**/workspaces/suite-studio');
    await workspaceDialog.waitFor({ state: 'detached' });
    check(await page.getByRole('heading', { name: 'Suite Studio', level: 1 }).isVisible(), 'a new workspace opens on its own page');

    await page.getByRole('button', { name: 'New site', exact: true }).first().click();
    const siteDialog = page.getByRole('dialog', { name: 'New site in Suite Studio', exact: true });
    await siteDialog.getByRole('textbox', { name: 'Site name', exact: true }).fill('Spring launch');
    await siteDialog.getByRole('button', { name: 'Create site', exact: true }).click();
    await siteDialog.waitFor({ state: 'detached' });
    const card = page.getByRole('link', { name: 'Spring launch', exact: true });
    await card.waitFor();
    check(await card.isVisible(), 'a new site is listed in the workspace');

    // Sample content is published, but this site has no website address for it to be live on.
    await page.goto(new URL('/workspaces/cedar-house/careers', env.mock).toString());
    await env.openSection(page, 'Pages');
    const home = page.getByRole('region', { name: 'Home settings', exact: true });
    await home.getByRole('textbox', { name: 'Page name', exact: true }).waitFor();
    check(await home.getByText(/Live site is up to date/).count() === 0 && await home.getByText('Published', { exact: true }).count() === 0,
      'a site with no website does not say its live site is up to date');

    await env.openSection(page, 'CMS');
    await page.getByRole('navigation', { name: /^Collections/ }).first().getByRole('button', { name: /^Articles/ }).click();
    await page.getByRole('gridcell').filter({ hasText: /\S/ }).first().click();
    const header = page.getByRole('button', { name: /^Back/ }).first();
    await header.waitFor();
    check(await page.getByRole('status').or(page.locator('header')).getByText('Published', { exact: true }).count() === 0,
      'nor does an item’s editor say it is published');

    await page.goto(new URL('/workspaces/cedar-house/members', env.mock).toString());
    const members = page.getByRole('table', { name: 'Cedar House members', exact: true });
    await members.waitFor();
    const invite = async email => {
      await page.getByRole('button', { name: 'Invite', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Invite to Cedar House', exact: true });
      await dialog.getByRole('textbox', { name: 'Email address', exact: true }).fill(email);
      await dialog.getByRole('checkbox', { name: /Main website/ }).check();
      await dialog.getByRole('button', { name: 'Send invitation', exact: true }).click();
      return dialog;
    };
    await (await invite('new.editor@cedarhouse.example')).waitFor({ state: 'detached' });
    const row = members.getByRole('row').filter({ hasText: 'new.editor@cedarhouse.example' });
    await row.waitFor();
    check(/Invited/.test(await row.innerText()), 'an invited person is listed as Invited');
    await row.getByRole('button', { name: 'Invitation to new.editor@cedarhouse.example actions', exact: true }).click();
    await page.getByRole('menuitem', { name: /Revoke/ }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: /Revoke/ }).click();
    await row.waitFor({ state: 'detached' });
    check(true, 'a revoked invitation leaves the list');

    // Without email the person gets a link to copy; opening it joins the workspace.
    await page.evaluate(() => sessionStorage.setItem('three-acts:mock-delivery', 'link'));
    await (await invite('joiner@cedarhouse.example')).waitFor({ state: 'detached' });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(env.mock).origin });
    await env.toastButton(page, 'Invitation ready for joiner@cedarhouse.example', 'Copy link').click();
    let link = '';
    for (const until = Date.now() + 15000; Date.now() < until && !link.includes('/invitations#');) link = await page.evaluate(() => navigator.clipboard.readText());
    check(link.includes('/invitations#'), 'without email, Source offers a link to copy');
    await page.goto(link);
    await page.getByRole('textbox', { name: /name/i }).first().fill('Jo Joiner');
    for (const password of await page.locator('input[type=password]').all()) await password.fill('audit-local-password');
    await page.getByRole('button', { name: /Accept|Join|Create/ }).click();
    await page.waitForURL(url => !url.pathname.startsWith('/invitations'));
    check(true, 'the link accepts the invitation and signs the person in');
    await page.screenshot({ path: `${env.out}/dashboard-members.png` });
    return { results };
  } finally {
    await ctx.close();
  }
}
