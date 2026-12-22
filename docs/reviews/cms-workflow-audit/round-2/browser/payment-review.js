// Payments that need a person: closing one the customer never paid, and
// marking one that was paid too late as handled. The payment answers are
// stand-ins, because the local API has no payment database.
async page => {
  const env = globalThis.CMS_AUDIT_ENV || page.cmsAuditEnv;
  const context = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
  const editor = await context.newPage();
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); results.push(`PASS ${message}`); };
  const attempt = values => ({ provider: 'stripe', reference: null, status: 'pending', createdAt: new Date(Date.now() - 3 * 3600_000).toISOString(), overdue: true, checks: 4, nextCheck: null, issue: null, ...values });
  let features = ['auth', 'commerce', 'forms'];
  let attempts = [
    attempt({ id: 'late', status: 'expired', reference: 'cs_test_late', overdue: false, issue: 'late_payment' }),
    attempt({ id: 'stuck' }),
    attempt({ id: 'paid-after-all', reference: 'cs_test_paid' }),
    attempt({ id: 'open-now', overdue: false, createdAt: new Date().toISOString() })
  ];
  const decisions = [];
  await editor.route('**/api/site/features', route => route.fulfill({ json: { ok: true, data: { features, operations: true } } }));
  await editor.route('**/api/finance/recovery', route => route.fulfill({ json: { ok: true, data: { available: true, attempts, more: false } } }));
  await editor.route('**/api/finance/resolve', async route => {
    const body = route.request().postDataJSON();
    decisions.push(body);
    if (body.attemptId === 'broken') return route.fulfill({ status: 503, json: { ok: false, error: { code: 'payment_store_unavailable', message: 'The checkout database is unavailable.' } } });
    attempts = attempts.filter(({ id }) => id !== body.attemptId);
    if (body.attemptId === 'paid-after-all') return route.fulfill({ status: 409, json: { ok: false, error: { code: 'payment_paid', message: 'This payment was paid, so it can’t be closed as unpaid. Its order is under Orders.' } } });
    return route.fulfill({ json: { ok: true, data: { attemptId: body.attemptId, status: 'expired' } } });
  });
  const open = async (scenario, hash = '') => {
    const url = new URL(env.cms);
    url.searchParams.set('payment-check', scenario);
    url.hash = hash;
    await editor.goto(url.toString());
  };
  const review = editor.getByRole('button', { name: 'Review payments', exact: true });
  const dialog = editor.getByRole('dialog', { name: 'Payments to review' });
  const item = text => dialog.getByRole('listitem').filter({ hasText: text });
  const confirm = editor.getByRole('alertdialog');
  const toast = text => editor.locator('[data-cms-toast]').filter({ hasText: text });
  try {
    await env.signIn(editor);
    await open('orders', 'ecommerce');
    await editor.getByRole('button', { name: /^Orders\s+\d+$/ }).click();
    await editor.getByText('3 payments need attention', { exact: true }).waitFor();
    results.push('PASS Orders says how many payments need attention');
    await review.click();
    await item('Paid after the checkout ended').waitFor();
    check(await item('cs_test_late').count() === 1, 'a late payment shows its reference at the provider');
    check(await item('open-now').getByRole('button').count() === 0, 'a customer who may still be paying can’t be interrupted');
    await editor.screenshot({ path: `${env.out}/${env.tag}-payment-review.png` });

    await item('late').getByRole('button', { name: 'Mark as handled', exact: true }).click();
    await confirm.waitFor();
    await editor.screenshot({ path: `${env.out}/${env.tag}-payment-review-confirm.png` });
    await editor.keyboard.press('Escape');
    await confirm.waitFor({ state: 'detached' });
    check(decisions.length === 0 && await dialog.isVisible(), 'backing out changes nothing and keeps the list open');
    check(await item('late').getByRole('button').evaluate(button => document.activeElement === button), 'and returns focus to the button');

    await item('late').getByRole('button').click();
    await confirm.getByRole('button', { name: 'Mark as handled', exact: true }).click();
    await item('cs_test_late').waitFor({ state: 'detached' });
    await toast('Payment marked as handled').waitFor();
    check(decisions[0].attemptId === 'late' && decisions[0].action === 'late_payment_handled', 'a handled payment leaves the list');
    check(await dialog.evaluate(element => element.contains(document.activeElement)), 'focus stays in the list');

    await item('stuck').getByRole('button', { name: 'Close as unpaid', exact: true }).click();
    await confirm.getByRole('button', { name: 'Close as unpaid', exact: true }).click();
    await item('stuck').waitFor({ state: 'detached' });
    check(decisions[1].attemptId === 'stuck' && decisions[1].action === 'close_unpaid', 'an unpaid payment can be closed');

    await item('paid-after-all').getByRole('button').click();
    await confirm.getByRole('button', { name: 'Close as unpaid', exact: true }).click();
    await toast('The customer did pay').waitFor();
    await item('paid-after-all').waitFor({ state: 'detached' });
    results.push('PASS a payment that turns out to be paid isn’t closed, and the list catches up');

    attempts = [attempt({ id: 'broken' })];
    await dialog.getByRole('button', { name: 'Refresh', exact: true }).click();
    await item('broken').getByRole('button').click();
    await confirm.getByRole('button', { name: 'Close as unpaid', exact: true }).click();
    await toast('Couldn’t close the payment').waitFor();
    check(await item('broken').count() === 1, 'a failure says so and keeps the payment');
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();

    features = ['auth', 'forms'];
    await open('shop-off');
    await editor.getByText('1 payment needs attention', { exact: true }).waitFor();
    check(await editor.getByRole('navigation', { name: 'Site', exact: true }).getByRole('button', { name: 'Ecommerce', exact: true }).count() === 0, 'a shop that is off still shows payments that need someone');
    await editor.screenshot({ path: `${env.out}/${env.tag}-payment-review-shop-off.png` });
    attempts = [];
    const empty = editor.waitForResponse('**/api/finance/recovery');
    await open('shop-off-settled');
    await empty;
    await editor.getByRole('navigation', { name: 'Site', exact: true }).waitFor();
    check(await review.count() === 0, 'and shows nothing once every payment is settled');
    return { env: { cms: env.cms, api: env.api, tag: env.tag }, results };
  } finally {
    await context.close();
  }
}
