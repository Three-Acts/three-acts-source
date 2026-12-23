// Leaving a page, a site setting or the form and collection builders during a save
// waits for it, rather than offering to discard what is already on its way.
// Sample data: the save is held in the browser.
async page => {
  const env = page.cmsAuditEnv;
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(`${message}\nafter:\n${results.join('\n')}`); results.push(`PASS ${message}`); };
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(30000);
  try {
    await env.signInMock(p, '/workspaces/cedar-house/main');
    const section = name => p.getByRole('navigation', { name: 'Site', exact: true }).getByRole('button', { name, exact: true });
    const hold = method => p.evaluate(name => sessionStorage.setItem('three-acts:mock-hold', name), method);
    /** Saves with `method` held, tries to leave, then lets the save land. */
    const leaveDuringSave = async ({ name, method, save, leave, arrived }) => {
      await hold(method);
      await save();
      await p.waitForTimeout(500);
      await leave();
      await env.toast(p, 'Still saving').first().waitFor({ state: 'attached', timeout: 5000 }).catch(() => {});
      check(await env.toast(p, 'Still saving').count() > 0 && await p.getByRole('alertdialog').count() === 0, `${name}: leaving during a save waits for it`);
      await hold('');
      await arrived.waitFor({ timeout: 10000 });
      check(await p.getByRole('alertdialog').count() === 0, `${name}: and moves on once it is saved`);
    };

    await section('Pages').click();
    const pageName = p.getByRole('textbox', { name: 'Page name', exact: true });
    await pageName.fill('Welcome home');
    await leaveDuringSave({
      name: 'page settings', method: 'saveRecord',
      save: () => pageName.press('ControlOrMeta+s'),
      leave: () => section('Forms').click(),
      arrived: p.getByRole('button', { name: 'New form', exact: true })
    });

    await section('Settings').click();
    const settings = p.getByRole('navigation', { name: 'Settings sections', exact: true });
    await settings.getByRole('button', { name: 'Emails', exact: true }).click();
    const sender = p.getByRole('textbox', { name: /^Sender name/ });
    await sender.fill('Cedar House bookings');
    await p.getByRole('textbox', { name: /^Sender address/ }).fill('hello@studio.example');
    await leaveDuringSave({
      name: 'email settings', method: 'updateSiteConfig',
      save: () => sender.press('ControlOrMeta+s'),
      leave: () => section('Forms').click(),
      arrived: p.getByRole('button', { name: 'New form', exact: true })
    });

    await section('Settings').click();
    await settings.getByRole('button', { name: 'Redirects', exact: true }).click();
    await p.getByRole('button', { name: /^New redirect$/i }).first().click();
    const source = p.getByRole('textbox', { name: 'Source path', exact: true });
    await source.fill('/saved-on-the-way');
    await p.getByRole('textbox', { name: 'Target URL', exact: true }).fill('/about');
    await leaveDuringSave({
      name: 'redirects', method: 'saveRecord',
      save: () => source.press('ControlOrMeta+s'),
      leave: () => section('Forms').click(),
      arrived: p.getByRole('button', { name: 'New form', exact: true })
    });

    await p.getByRole('button', { name: 'New form', exact: true }).click();
    const form = p.getByRole('region', { name: 'New form', exact: true });
    await form.getByRole('textbox', { name: 'Name', exact: true }).first().fill('Book a table');
    await leaveDuringSave({
      name: 'form builder', method: 'siteContent.updateForms',
      save: () => form.getByRole('button', { name: 'Create form', exact: true }).click(),
      leave: () => section('Pages').click(),
      arrived: pageName
    });

    await section('CMS').click();
    await p.getByRole('button', { name: 'New collection', exact: true }).click();
    const collection = p.getByRole('region', { name: 'New collection', exact: true });
    await collection.getByRole('textbox', { name: 'Name', exact: true }).fill('Team members');
    await leaveDuringSave({
      name: 'collection builder', method: 'siteContent.updateSchema',
      save: () => collection.getByRole('button', { name: 'Create collection', exact: true }).click(),
      leave: () => section('Pages').click(),
      arrived: pageName
    });
    return results.join('\n');
  } finally {
    await ctx.close();
  }
}
