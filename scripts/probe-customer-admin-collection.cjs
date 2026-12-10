const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('@playwright/test');

(async () => {
  const output = path.resolve(__dirname, '../test-results/collection-acceptance');
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const customer = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await customer.goto('http://localhost:3000', { waitUntil: 'networkidle' });
    await customer.getByPlaceholder('Enter mobile number').fill('9000000101');
    await customer.getByRole('button', { name: 'Continue' }).click();
    await customer.waitForTimeout(1000);
    console.log('CUSTOMER_AUTH:', (await customer.locator('body').innerText()).slice(0, 1400));
    await customer.screenshot({ path: path.join(output, 'customer-auth-step-390.png'), fullPage: true });
    const fill = customer.getByRole('button', { name: 'Fill' });
    if (await fill.isVisible().catch(() => false)) await fill.click();
    await customer.waitForTimeout(1800);
    for (let slide = 0; slide < 6 && await customer.getByRole('button', { name: 'Get Started' }).isVisible().catch(() => false); slide++) {
      await customer.getByRole('button', { name: 'Get Started' }).click();
      await customer.waitForTimeout(250);
    }
    if (await customer.getByRole('button', { name: 'Enter Location Manually' }).isVisible().catch(() => false)) {
      await customer.getByRole('button', { name: 'Enter Location Manually' }).click();
      await customer.waitForTimeout(350);
      console.log('CUSTOMER_LOCATION:', (await customer.locator('body').innerText()).slice(0, 1000));
      await customer.getByText('101, 101 Test Lane, Vijayawada, Andhra Pradesh, 520001').click();
      await customer.waitForTimeout(800);
    }
    if (await customer.getByText("What's your name?").isVisible().catch(() => false)) {
      await customer.getByLabel('Full name').fill('E2E Verified Customer');
      await customer.getByRole('button', { name: 'Continue' }).click();
      await customer.waitForTimeout(700);
    }
    console.log('CUSTOMER_AFTER_LOGIN:', (await customer.locator('body').innerText()).slice(0, 2200));
    await customer.screenshot({ path: path.join(output, 'customer-authenticated-390.png'), fullPage: true });
    if (await customer.getByText('Review summary & OTP').isVisible().catch(() => false)) {
      await customer.getByText('Review summary & OTP').click();
      await customer.waitForTimeout(700);
      console.log('CUSTOMER_REVIEW:', (await customer.locator('body').innerText()).slice(0, 2200));
      assert.match(await customer.locator('body').innerText(), /Final collection value\s*₹3484\.00/);
      await customer.screenshot({ path: path.join(output, 'customer-review-390.png'), fullPage: true });
    }
    await customer.close();

    const admin = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await admin.goto('http://localhost:3001', { waitUntil: 'networkidle' });
    await admin.getByPlaceholder('you@company.com').fill('superadmin.e2e@aslikaata.test');
    await admin.locator('input[type=password]').fill('E2ePass!234');
    await admin.getByRole('button', { name: /SIGN IN TO COMMAND CENTER/i }).click();
    await admin.waitForTimeout(1800);
    console.log('ADMIN_AFTER_LOGIN:', (await admin.locator('body').innerText()).slice(0, 2400));
    console.log('ADMIN_BUTTONS:', await admin.getByRole('button').evaluateAll(nodes => nodes.slice(0, 22).map(node => ({ text: node.textContent?.trim(), aria: node.getAttribute('aria-label') }))));
    await admin.getByRole('button', { name: 'Open navigation' }).click();
    await admin.waitForTimeout(500);
    console.log('ADMIN_NAV:', (await admin.locator('body').innerText()).slice(0, 1250));
    console.log('ADMIN_NAV_TAIL:', (await admin.locator('body').innerText()).slice(-1600));
    await admin.screenshot({ path: path.join(output, 'admin-navigation-390.png'), fullPage: true });
    await admin.getByText('Pickup Management', { exact: true }).click();
    await admin.waitForTimeout(1000);
    console.log('ADMIN_PICKUPS:', (await admin.locator('body').innerText()).slice(0, 3300));
    await admin.screenshot({ path: path.join(output, 'admin-pickups-390.png'), fullPage: true });
    await admin.getByRole('button', { name: 'View details' }).click();
    await admin.waitForTimeout(800);
    const detailText = await admin.locator('body').innerText();
    console.log('ADMIN_DETAIL:', detailText.slice(-10000));
    assert.match(detailText, /Purchase amount\s*₹3,484\.00/);
    assert.match(detailText, /Piece 2 · FINALIZED/);
    assert.match(detailText, /Review 4 · revision 4/);
    await admin.screenshot({ path: path.join(output, 'admin-pickup-detail-390.png'), fullPage: true });
    await admin.getByText('Employee Purchase Evidence', { exact: true }).scrollIntoViewIfNeeded();
    await admin.screenshot({ path: path.join(output, 'admin-piece-gallery-390.png') });
    await admin.getByRole('button', { name: /Double Door Refrigerator piece 2/i }).click();
    await admin.getByText('Double Door Refrigerator · Piece 2', { exact: true }).waitFor();
    await admin.screenshot({ path: path.join(output, 'admin-piece-two-viewer-390.png') });
    await admin.screenshot({ path: path.join(output, 'admin-authenticated-390.png'), fullPage: true });
    await admin.close();
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
