// An order's read-only fields: amounts are written as money and the line items
// carry the same lock as other read-only values. Uses the demo's sample orders.
async page => {
  const env = page.cmsAuditEnv;
  const ctx = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
  page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  try {
    await env.signInMock(page, '/workspaces/cedar-house/main');
    await env.openSection(page, 'Ecommerce');
    await page.getByRole('button', { name: /^Orders/ }).click();
    const grid = page.getByRole('grid');
    await grid.getByRole('row').nth(1).getByRole('gridcell').nth(1).click();
    const amount = page.getByText(/^\$[\d,]+\.\d\d$/);
    await amount.first().waitFor();
    const text = await page.locator('main').innerText();
    for (const label of ['Subtotal', 'Total']) {
      check(new RegExp(`(^|\\n)${label}\\n[^$]{0,80}\\$[\\d,]+\\.\\d\\d\\n`).test(text), `${label} is written as money`);
    }
    check(/\nLine items\n[\s\S]{0,80}?Set by the site\n/.test(text), 'the line items carry the lock too');
    await page.screenshot({ path: `${env.out}/order-fields.png`, fullPage: true });
    return { results };
  } finally {
    await ctx.close();
  }
}
