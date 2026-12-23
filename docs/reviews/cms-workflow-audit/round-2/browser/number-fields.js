// A number typed or pasted the way people write it is saved whole or refused,
// never cut short. "1,299.00" once saved as a price of 1.
// Isolation: creates one draft product and deletes it.
async page => {
  const env = page.cmsAuditEnv ?? globalThis.CMS_AUDIT_ENV;
  const results = [];
  const check = (condition, message) => { results.push(`${condition ? 'PASS' : 'FAIL'} ${message}`); };
  const base = `${env.api}/api/cms/collections/products/records`;
  const root = page.context().browser();
  let headers;
  let id;
  let last;
  try {
    // Browsers in different places group and mark decimals differently. The field reads them alike.
    for (const locale of ['en-US', 'en-ZA', 'de-DE']) {
      const ctx = last = await root.newContext({ viewport: { width: 1440, height: 1000 }, locale });
      page = await ctx.newPage();
      ({ headers } = await env.signIn(page, env));
      if (!id) {
        const { values } = (await (await page.request.get(base, { headers })).json()).data.records[0];
        const stamp = Date.now();
        const body = await (await page.request.post(base, { headers, data: { values: { ...values, title: `Number fixture ${stamp}`, slug: `number-fixture-${stamp}`, sku: `NUM-${stamp}`, price: 5, inventory: 5 } } })).json();
        if (!body.ok) throw new Error(JSON.stringify(body));
        id = body.data.id;
        await page.reload();
      }
      const stored = async () => (await (await page.request.get(`${base}/${id}`, { headers })).json()).data.values;
      const becomes = async (key, expected) => {
        for (let attempt = 0; attempt < 40; attempt++) {
          if ((await stored())[key] === expected) return true;
          await page.waitForTimeout(200);
        }
        return false;
      };
      await env.openCollection(page, 'Products');
      await page.getByRole('gridcell', { name: /^Number fixture / }).first().click();
      const price = page.getByRole('textbox', { name: /^Price/ }).first();
      const stock = page.getByRole('textbox', { name: /^Inventory/ }).first();
      await price.waitFor();
      let next = 6;
      const reset = async (field, key) => { next += 1; await field.fill(String(next)); await field.press('Tab'); await becomes(key, next); };
      for (const [text, number] of [['1,299.00', 1299], ['1,299', 1299], ['12,50', 12.5], ['1 299,50', 1299.5]]) {
        await reset(price, 'price');
        await price.fill('');
        await price.pressSequentially(text, { delay: 20 });
        const kept = await price.inputValue();
        await price.press('Tab');
        check(kept === text && await becomes('price', number) && await price.inputValue() === String(number), `${locale}: typing "${text}" saves ${number} and shows it`);
      }
      if (locale !== 'en-US') { await ctx.close(); continue; }

      await reset(price, 'price');
      await price.fill('£1,299.00');
      await price.press('Tab');
      check(await becomes('price', 1299), 'a pasted price with its symbol saves whole');
      await reset(stock, 'inventory');
      await stock.fill('1,000');
      await stock.press('Tab');
      check(await becomes('inventory', 1000), 'stock of "1,000" saves as a thousand');
      await stock.press('ArrowUp');
      await stock.press('Shift+ArrowDown');
      check(await stock.inputValue() === '991' && await becomes('inventory', 991), 'the arrow keys step by 1, and by 10 with Shift');

      await price.fill('12 apples');
      await price.press('Tab');
      const reason = await page.getByText('Price must be a number.', { exact: true }).first().waitFor({ timeout: 8000 }).then(() => true, () => false);
      check(reason && await price.getAttribute('aria-invalid') === 'true' && await price.inputValue() === '12 apples', 'text that isn’t a number stays in the field, marked with the reason');
      await page.waitForTimeout(2500);
      check((await stored()).price === 1299, 'the saved price is untouched');
      check(!(await page.locator('[role="status"]').allTextContents()).includes('Saved'), 'the editor doesn’t say "Saved"');
      await price.fill('15');
      await price.press('Tab');
      check(await becomes('price', 15) && await price.getAttribute('aria-invalid') !== 'true', 'a number clears the error and saves');
      await ctx.close();
    }
  } finally {
    if (id) await page.request.delete(`${base}/${id}`, { headers }).catch(() => {});
    await last?.close().catch(() => {});
  }
  if (results.some(result => result.startsWith('FAIL'))) throw new Error(results.join('\n'));
  return results;
}
