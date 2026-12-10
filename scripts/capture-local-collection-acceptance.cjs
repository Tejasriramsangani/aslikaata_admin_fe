const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('@playwright/test');

const output = path.resolve(__dirname, '../test-results/collection-acceptance');
const targets = [
  ['customer', 'http://localhost:3000'],
  ['admin', 'http://localhost:3001'],
  ['employee', 'http://localhost:3002'],
];

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    for (const [name, url] of targets) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
      page.on('requestfailed', (request) => console.log(`${name} request failed: ${request.method()} ${request.url()} ${request.failure()?.errorText}`));
      page.on('console', (message) => { if (message.type() === 'error') console.log(`${name} console: ${message.text()}`); });
      const response = await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(2000);
      if (!response || response.status() !== 200) throw new Error(`${name} returned ${response?.status() ?? 'no response'}`);
      const file = path.join(output, `${name}-entry-390.png`);
      await page.screenshot({ path: file, fullPage: true });
      console.log(`${name}: ${response.status()} ${file}`);
      if (name === 'employee') {
        await page.getByLabel('Mobile number').fill('9000000801');
        await page.getByRole('button', { name: /Send Login OTP/i }).click();
        await page.getByRole('button', { name: 'Fill' }).waitFor({ timeout: 10000 });
        await page.getByRole('button', { name: 'Fill' }).click();
        await page.getByRole('button', { name: 'Fill' }).waitFor({ state: 'detached', timeout: 15000 });
        await page.waitForTimeout(2000);
        const dashboardFile = path.join(output, 'employee-authenticated-390.png');
        await page.screenshot({ path: dashboardFile, fullPage: true });
        console.log(`employee authenticated: ${dashboardFile}`);
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
