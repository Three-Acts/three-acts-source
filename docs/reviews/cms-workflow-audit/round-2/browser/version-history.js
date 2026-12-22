// Real authenticated history and restore on a disposable article category. No publish or deployment.
async page => {
  const env = page.cmsAuditEnv;
  const context = await page.context().browser().newContext({ viewport: { width: 1024, height: 700 } });
  page = await context.newPage();
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  const button = (name, area = page) => area.getByRole('button', { name, exact: true });
  const dialog = page.getByRole('dialog', { name: 'Version history' });
  const saves = dialog.getByLabel('Previous saves');
  const open = async () => {
    await button('More actions').click();
    await page.getByRole('menuitem', { name: 'Version history' }).click();
    await dialog.waitFor();
  };
  const restore = async () => {
    await button('Restore version', dialog).click();
    await button('Restore version', page.getByRole('alertdialog')).click();
  };
  let headers;
  let url;
  try {
    ({ headers } = await env.signIn(page));
    const base = `${env.api}/api/cms/collections/article-categories/records`;
    const stamp = Date.now();
    const name = `History fixture ${stamp}`;
    const created = await (await page.request.post(base, {
      headers, data: { values: { name, slug: `history-${stamp}`, description: 'Original text' } }
    })).json();
    if (!created.ok) throw new Error(JSON.stringify(created));
    url = `${base}/${created.data.id}`;
    const read = async () => (await (await page.request.get(url, { headers })).json()).data;
    const change = async (record, description) => {
      const next = { ...record, values: { ...record.values, description } };
      const updated = await (await page.request.put(url, { headers, data: { record: next, expectedModifiedAt: record.modifiedAt } })).json();
      if (!updated.ok) throw new Error(JSON.stringify(updated));
      return updated.data;
    };
    let item = created.data;
    for (let index = 1; index <= 21; index++) item = await change(item, `Revision ${index}`);
    await env.openCollection(page, 'Article categories');
    await page.getByRole('gridcell', { name, exact: true }).click();
    const description = page.getByRole('textbox', { name: 'Description', exact: true });
    await description.waitFor();
    await open();
    await button('Load older versions').click();
    const oldest = saves.getByRole('button').nth(20);
    await oldest.click();
    check(await dialog.getByText('Original text', { exact: true }).isVisible() &&
      await dialog.getByText('Revision 21', { exact: true }).isVisible(), 'pagination compares the current save with the selected prior version');
    check(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth), 'comparison fits the minimum supported viewport');
    await page.screenshot({ path: `${env.out}/${env.tag}-history.png` });
    await restore();
    await dialog.waitFor({ state: 'hidden' });
    const current = await read();
    check(await description.inputValue() === 'Original text' && current.values.description === 'Original text' &&
      !current.liveValues, 'restore updates the editor and server without publishing');
    await open();
    await dialog.getByText('Revision 21', { exact: true }).waitFor();
    await change(current, 'Changed elsewhere');
    await restore();
    await dialog.getByRole('alert').waitFor();
    check((await read()).values.description === 'Changed elsewhere', 'a stale restore cannot overwrite a newer save');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'More actions');
    check(true, 'Escape returns focus to the actions menu');
    return { results };
  } finally {
    if (url) await page.request.delete(url, { headers });
    await context.close();
  }
}
