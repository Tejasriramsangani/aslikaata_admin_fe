const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('@playwright/test');

(async () => {
  const output = path.resolve(__dirname, '../test-results/collection-acceptance');
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, permissions: ['camera'], args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  page.on('console', message => { if (message.type() === 'error') console.log('console:', message.text()); });
  page.on('requestfailed', request => console.log('request failed:', request.method(), request.url(), request.failure()?.errorText));
  page.on('response', async response => { if (/purchase-lines|pickups\/000000000000000000000701/.test(response.url()) && response.request().method() === 'GET') { try { const data = await response.json(); console.log('API:', response.status(), response.url(), JSON.stringify(data).slice(0, 3000)); } catch {} } });
  try {
    await page.goto('http://localhost:3002', { waitUntil: 'networkidle' });
    await page.getByLabel('Mobile number').fill('9000000801');
    await page.getByRole('button', { name: /Send Login OTP/i }).click();
    await page.getByRole('button', { name: 'Fill' }).click();
    await page.getByRole('button', { name: 'Fill' }).waitFor({ state: 'detached', timeout: 15000 });
    await page.getByRole('button', { name: 'Continue Pickup' }).click();
    await page.waitForTimeout(2000);
    console.log('URL:', page.url());
    console.log('SCREEN:', (await page.locator('body').innerText()).slice(0, 6000));
    await page.screenshot({ path: path.join(output, 'employee-continue-pickup-390.png'), fullPage: true });
    await page.getByRole('button', { name: 'Edit Details' }).click();
    await page.waitForTimeout(1500);
    console.log('EDIT SCREEN:', (await page.locator('body').innerText()).slice(0, 8000));
    await page.screenshot({ path: path.join(output, 'employee-edit-details-390.png'), fullPage: true });
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
