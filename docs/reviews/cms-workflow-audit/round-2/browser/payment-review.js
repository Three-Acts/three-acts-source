// Payments without an order, as rows at the top of Orders: opening one,
// closing one the customer never paid, marking one that was paid too late as
// handled, and staying out of everything that is about orders. The payment
// answers are stand-ins, because the local API has no payment database.
async page => {
  const env = globalThis.CMS_AUDIT_ENV || page.cmsAuditEnv;
  const context = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
  const editor = await context.newPage();
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  const attempt = ({ id, ...values }) => ({
    id, provider: 'stripe', reference: `cs_${id}`, status: 'pending', createdAt: new Date(Date.now() - 3 * 3600_000).toISOString(), overdue: true, checks: 4, nextCheck: null, issue: null,
    orderNumber: 'TA-90001', amount: 149, currency: 'USD', customerName: 'Sample Customer', customerEmail: `${id}@shop.example`, items: [{ name: 'Studio Theme', quantity: 1 }], paid: null, ...values
  });
  // What an API without the order's details sends.
  const { orderNumber, amount, currency, customerName, customerEmail, items, paid, ...bare } = attempt({ id: 'older-api', status: 'expired', overdue: false, issue: 'late_payment' });
  let queue = [
    attempt({ id: 'stuck' }),
    attempt({ id: 'open-now', overdue: false, createdAt: new Date().toISOString() }),
    attempt({ id: 'mismatch', issue: 'mismatch', paid: { amount: 129, currency: 'USD' } }),
    attempt({ id: 'late', status: 'expired', overdue: false, issue: 'late_payment' }),
    attempt({ id: 'paid-after-all' }),
    attempt({ id: 'broken', provider: 'paystack' }),
    bare
  ];
  let mayRead = true;
  const decisions = [];
  const refuse = (route, status, code, message) => route.fulfill({ status, json: { ok: false, error: { code, message } } });
  await editor.route('**/api/site/features', route => route.fulfill({ json: { ok: true, data: { features: ['auth', 'commerce', 'forms'], operations: true } } }));
  await editor.route('**/api/finance/recovery', route => mayRead
    ? route.fulfill({ json: { ok: true, data: { available: true, attempts: queue, more: false } } })
    : refuse(route, 403, 'forbidden', 'Finance requires a site administrator.'));
  await editor.route('**/api/finance/resolve', async route => {
    const body = route.request().postDataJSON();
    decisions.push(body);
    if (body.attemptId === 'broken') return refuse(route, 503, 'payment_store_unavailable', 'The checkout database is unavailable.');
    if (body.attemptId === 'mismatch' && body.action === 'close_unpaid') {
      queue = queue.map(payment => payment.id === 'mismatch' ? { ...payment, status: 'expired', overdue: false } : payment);
    } else queue = queue.filter(({ id }) => id !== body.attemptId);
    if (body.attemptId === 'paid-after-all') return refuse(route, 409, 'payment_paid', 'This payment was paid, so it can’t be closed as unpaid. Its order is under Orders.');
    return route.fulfill({ json: { ok: true, data: { attemptId: body.attemptId, status: 'expired' } } });
  });
  const open = async scenario => {
    const url = new URL(env.cms);
    url.searchParams.set('payment-check', scenario);
    url.hash = 'ecommerce';
    await editor.goto(url.toString());
    await editor.getByRole('button', { name: /^Orders\s+\d+$/ }).click();
  };
  const grid = editor.getByRole('grid');
  const row = text => grid.getByRole('row').filter({ hasText: text });
  const payments = row('Not placed yet');
  const panel = editor.getByRole('region', { name: 'Payment without an order' });
  const action = name => panel.getByRole('button', { name, exact: true });
  const confirm = editor.getByRole('alertdialog');
  const toast = text => editor.locator('[data-cms-toast]').filter({ hasText: text });
  const back = () => panel.getByRole('button', { name: 'Back to table' }).click();
  // Focus returns once a dialog has finished closing.
  const focused = async locator => {
    const element = await locator.elementHandle();
    return editor.waitForFunction(node => node === document.activeElement, element, { timeout: 3000 }).then(() => true, () => false);
  };
  const shot = name => editor.screenshot({ path: `${env.out}/${env.tag}-payment-${name}.png` });
  try {
    await env.signIn(editor);
    await open('orders');
    await row('stuck@shop.example').waitFor();
    const order = (await payments.allInnerTexts()).map(text => /([\w-]+)@shop/.exec(text)?.[1] ?? 'older-api');
    check(order.join() === 'mismatch,late,older-api,stuck,open-now,paid-after-all,broken', 'payments to review come first, then those that are waiting');
    check(await row('mismatch@').getByText('Needs review').count() === 1 && await row('stuck@').getByText('Waiting').count() === 1, 'each says where it stands');
    const orders = Number(/\d+/.exec(await editor.getByRole('button', { name: /^Orders\s+\d+$/ }).innerText())[0]);
    check(await editor.locator('footer').getByText(`${orders} order`).count() === 1, 'no count includes them');
    await shot('rows');

    await payments.first().focus();
    await editor.keyboard.press('ArrowDown');
    check(await focused(payments.nth(1)), 'arrow keys move through them');
    await editor.keyboard.press('Enter');
    await panel.waitFor();
    check(await panel.getByText('The customer paid after the checkout ended, so there is no order. Refund them in Stripe first.').count() === 1, 'Enter opens one, which says what is wrong');
    check(await panel.getByText('cs_late').count() === 1 && await panel.getByText('1 × Studio Theme').count() === 1, 'with its reference and what was ordered');
    await shot('panel');
    await action('Mark as handled').click();
    await confirm.waitFor();
    await editor.keyboard.press('Escape');
    await confirm.waitFor({ state: 'detached' });
    check(decisions.length === 0 && await panel.isVisible() && await focused(action('Mark as handled')), 'backing out changes nothing and returns to the button');
    await action('Mark as handled').click();
    await confirm.getByRole('button', { name: 'Mark as handled', exact: true }).click();
    await toast('Payment marked as handled').waitFor();
    await panel.waitFor({ state: 'detached' });
    check(decisions[0].attemptId === 'late' && decisions[0].action === 'late_payment_handled' && await row('late@').count() === 0, 'a handled payment leaves the list');
    await editor.waitForFunction(() => document.activeElement?.getAttribute('role') === 'row');
    results.push('PASS and focus moves to the next row');

    await row('stuck@').click();
    await panel.getByText('The customer still hasn’t paid after two hours.').waitFor();
    await action('Close as unpaid').click();
    await confirm.getByRole('button', { name: 'Close as unpaid', exact: true }).click();
    await toast('Payment closed as unpaid').waitFor();
    check(decisions[1].attemptId === 'stuck' && decisions[1].action === 'close_unpaid', 'an unpaid payment can be closed');

    await row('open-now@').click();
    await panel.getByText('The customer may still be paying.').waitFor();
    check(await panel.getByRole('button').count() === 1, 'a customer who may still be paying can’t be interrupted');
    await back();
    check(await focused(row('open-now@')), 'Back returns to its row');

    await row('mismatch@').click();
    await panel.getByText('Stripe shows $129.00, but the order total is $149.00, so the order can’t be placed.').waitFor();
    await action('Close checkout').click();
    await confirm.getByRole('button', { name: 'Close checkout', exact: true }).click();
    await toast('Checkout closed').waitFor();
    await action('Mark as handled').waitFor();
    results.push('PASS closing a checkout with the wrong amount paid leaves the refund to handle');
    await back();

    await row('broken@').click();
    await action('Close as unpaid').click();
    await confirm.getByText('Check in Paystack').waitFor();
    await confirm.getByRole('button', { name: 'Close as unpaid', exact: true }).click();
    await toast('Couldn’t close the payment').waitFor();
    check(await panel.isVisible() && await focused(action('Close as unpaid')), 'a failure says so and keeps the payment open');
    await shot('failed');
    await toast('Couldn’t close the payment').locator('button').click();
    await back();

    await row('paid-after-all@').click();
    await action('Close as unpaid').click();
    await confirm.getByRole('button', { name: 'Close as unpaid', exact: true }).click();
    await toast('The customer did pay').waitFor();
    await panel.waitFor({ state: 'detached' });
    check(await row('paid-after-all@').count() === 0, 'a payment that turns out to be paid isn’t closed, and the list catches up');

    await row('open-now@').click();
    await panel.waitFor();
    queue = queue.filter(({ id }) => id !== 'open-now');
    await editor.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await toast('This payment has been settled').waitFor();
    await panel.waitFor({ state: 'detached' });
    results.push('PASS a payment that settles while it’s open says so and closes');

    await row('cs_older-api').or(payments.filter({ hasNotText: '@' })).first().click();
    await panel.waitFor();
    check(await panel.getByText('—', { exact: true }).count() === 5 && !/undefined|NaN/.test(await panel.innerText()), 'an API without the order’s details leaves dashes');
    await back();

    const search = editor.getByRole('searchbox').or(editor.getByPlaceholder(/^Search orders/)).first();
    await search.fill('mismatch@shop');
    await editor.waitForFunction(() => document.querySelectorAll('[role="grid"] [role="row"]').length === 2);
    check(await payments.count() === 1, 'search finds a payment by its email');
    await search.fill('TA-90001');
    await payments.first().waitFor({ state: 'detached' });
    results.push('PASS but not by the number of an order that doesn’t exist');
    await search.fill('');
    await payments.first().waitFor();

    const before = await payments.count();
    if (orders > 0) {
      await editor.getByRole('button', { name: 'Select', exact: true }).click();
      check(await payments.count() === before && await payments.getByRole('checkbox').count() === 0, 'payments can’t be selected');
      await payments.first().click({ force: true });
      check(await panel.count() === 0, 'or opened while selecting');
      await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
    }

    await toast('This payment has been settled').waitFor({ state: 'detached' });
    await payments.first().click();
    await panel.waitFor();
    mayRead = false;
    await editor.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await panel.waitFor({ state: 'detached' });
    check(await toast('This payment has been settled').count() === 0, 'losing access closes a payment without calling it settled');

    const refused = editor.waitForResponse('**/api/finance/recovery');
    await open('refused');
    await refused;
    await editor.locator('footer').getByText(`${orders} order`).waitFor();
    check(await payments.count() === 0 && await editor.locator('[data-cms-toast]').count() === 0, 'someone who may not see payments has plain Orders, without an error');
    return { env: { cms: env.cms, api: env.api, tag: env.tag }, results };
  } finally {
    await context.close();
  }
}
