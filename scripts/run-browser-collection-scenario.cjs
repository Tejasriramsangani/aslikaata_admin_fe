const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('@playwright/test');
const assert = require('node:assert/strict');

(async () => {
  const output = path.resolve(__dirname, '../test-results/collection-acceptance');
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge', headless: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'] });
  await context.route('https://127.0.0.1.invalid/isolated-upload', route => route.fulfill({ status: 200,
    headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: '{}' }));
  const page = await context.newPage();
  const errors = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  try {
    await page.goto('http://localhost:3002', { waitUntil: 'networkidle' });
    await page.getByLabel('Mobile number').fill('9000000801');
    await page.getByRole('button', { name: /Send Login OTP/i }).click();
    await page.getByRole('button', { name: 'Fill' }).click();
    await page.getByRole('button', { name: 'Fill' }).waitFor({ state: 'detached', timeout: 15000 });
    await page.getByRole('button', { name: 'Continue Pickup' }).click();
    await page.waitForTimeout(1200);
    console.log('AFTER_CONTINUE:', (await page.locator('body').innerText()).slice(0, 800));
    if (await page.getByRole('button', { name: 'Continue', exact: true }).isVisible().catch(() => false)) {
      await page.getByRole('button', { name: 'Continue', exact: true }).click();
    } else if (await page.getByRole('button', { name: 'Edit Details' }).isVisible().catch(() => false)) {
      await page.getByRole('button', { name: 'Edit Details' }).click();
    }
    await page.waitForTimeout(1500);
    console.log('AFTER_FIRST_NAV:', (await page.locator('body').innerText()).slice(0, 1400));
    assert.equal(await page.getByText('Photo evidence · 2 of 2 items verified').count(), 1);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.getByRole('button', { name: /Cardboard/ }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByText('Cardboard', { exact: true }).waitFor();
    await page.waitForTimeout(1000);
    console.log('AFTER_ADD:', (await page.locator('body').innerText()).slice(-1700));
    const cardboard = page.locator('div.rounded-2xl.bg-white').filter({ has: page.getByText('Cardboard', { exact: true }) }).last();
    await cardboard.locator('input[type=number]').first().fill('5');
    await cardboard.getByRole('button', { name: 'Capture Scrap Photo' }).click();
    await page.getByRole('button', { name: 'Capture photo' }).waitFor();
    await page.getByRole('button', { name: 'Capture photo' }).click();
    await page.getByRole('button', { name: 'Use Photo' }).click();
    await cardboard.getByText('Photo verified').waitFor({ timeout: 30000 });
    console.log('AFTER_PHOTO:', (await page.locator('body').innerText()).slice(-1700));
    assert.match(await page.locator('body').innerText(), /Photo evidence · 3 of 3 items verified/);
    await page.screenshot({ path: path.join(output, 'employee-cardboard-verified-390.png'), fullPage: true });
    await page.getByRole('button', { name: 'Checkout Overview' }).click();
    await page.getByText('Review Pickup Details', { exact: true }).waitFor({ timeout: 30000 });
    console.log('AFTER_CHECKOUT:', (await page.locator('body').innerText()).slice(-1400));
    assert.match(await page.locator('body').innerText(), /₹2,860/);
    await page.screenshot({ path: path.join(output, 'employee-cardboard-checkout-390.png'), fullPage: true });
    await page.getByRole('button', { name: 'Edit Details' }).click();
    await page.getByRole('button', { name: 'Add', exact: true }).waitFor({ timeout: 15000 });
    console.log('AFTER_REOPEN:', (await page.locator('body').innerText()).slice(-1400));
    const refrigeratorBeforeRetake = page.locator('div.rounded-2xl.bg-white').filter({ has: page.getByText('Double Door Refrigerator', { exact: true }) }).last();
    await refrigeratorBeforeRetake.getByText('1 of 1 verified').waitFor({ timeout: 20000 });
    console.log('PIECE_SLOT_RESTORED: existing server piece ID and photo association loaded after review reopen');
    await refrigeratorBeforeRetake.getByRole('button', { name: 'Retake' }).click();
    await page.getByRole('button', { name: 'Capture photo' }).waitFor();
    await page.waitForTimeout(1200);
    console.log('RETAKE_CAMERA_DIAGNOSTICS:', JSON.stringify({
      shutterEnabled: await page.getByRole('button', { name: 'Capture photo' }).isEnabled(),
      video: await page.locator('video').evaluate((video) => ({
        readyState: video.readyState, width: video.videoWidth, height: video.videoHeight,
        paused: video.paused, currentTime: video.currentTime, networkState: video.networkState,
        sourceAttached: Boolean(video.srcObject),
        tracks: video.srcObject instanceof MediaStream ? video.srcObject.getTracks().map((track) => ({ kind: track.kind, readyState: track.readyState, enabled: track.enabled })) : [],
      })),
      dialogText: (await page.getByRole('dialog', { name: 'Capture Scrap' }).innerText()).slice(-250),
    }));
    await page.getByRole('button', { name: 'Capture photo' }).click();
    await page.getByRole('button', { name: 'Use Photo' }).click();
    await refrigeratorBeforeRetake.getByText('Photo verified').waitFor({ timeout: 30000 });
    const cardboardBeforeRemoval = page.locator('div.rounded-2xl.bg-white').filter({ has: page.getByText('Cardboard', { exact: true }) }).last();
    await cardboardBeforeRemoval.getByRole('button', { name: 'Remove photo' }).click();
    await cardboardBeforeRemoval.getByText('Scrap photo required').waitFor({ timeout: 15000 });
    await cardboardBeforeRemoval.getByRole('button', { name: 'Capture Scrap Photo' }).click();
    await page.getByRole('button', { name: 'Capture photo' }).waitFor();
    await page.getByRole('button', { name: 'Capture photo' }).click();
    await page.getByRole('button', { name: 'Use Photo' }).click();
    await cardboardBeforeRemoval.getByText('Photo verified').waitFor({ timeout: 30000 });
    console.log('RETAKE_REMOVE_RECOVER: refrigerator replacement and Cardboard remove/recapture verified');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.getByRole('button', { name: /Geyser/ }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    const geyser = page.locator('div.rounded-2xl.bg-white').filter({ has: page.getByText('Geyser', { exact: true }) }).last();
    await geyser.getByText('Capture one photo of each individual scrap product.').waitFor({ timeout: 15000 });
    await geyser.locator('input[type=number]').first().fill('1');
    await geyser.getByRole('button', { name: 'Capture', exact: true }).click();
    await page.getByRole('button', { name: 'Capture photo' }).waitFor();
    await page.getByRole('button', { name: 'Capture photo' }).click();
    await page.getByRole('button', { name: 'Use Photo' }).click();
    await geyser.getByText('Photo verified').waitFor({ timeout: 30000 });
    console.log('AFTER_GEYSER:', (await page.locator('body').innerText()).slice(-1700));
    assert.match(await page.locator('body').innerText(), /₹3,360/);
    await page.screenshot({ path: path.join(output, 'employee-geyser-verified-390.png'), fullPage: true });
    await cardboard.getByRole('button', { name: 'Add another Cardboard entry' }).click();
    const cardboardEntries = page.locator('div.rounded-2xl.bg-white').filter({ has: page.getByText('Cardboard', { exact: true }) });
    await cardboardEntries.nth(1).locator('input[type=number]').first().fill('2');
    await cardboardEntries.nth(1).getByRole('button', { name: 'Capture Scrap Photo' }).click();
    await page.getByRole('button', { name: 'Capture photo' }).waitFor();
    await page.getByRole('button', { name: 'Capture photo' }).click();
    await page.getByRole('button', { name: 'Use Photo' }).click();
    await cardboardEntries.nth(1).getByText('Photo verified').waitFor({ timeout: 30000 });
    const ac = page.locator('div.rounded-2xl.bg-white').filter({ has: page.getByText('Air Conditioner', { exact: true }) }).last();
    await ac.getByRole('button', { name: 'Remove item' }).click();
    await ac.waitFor({ state: 'detached', timeout: 15000 });
    const fridge = page.locator('div.rounded-2xl.bg-white').filter({ has: page.getByText('Double Door Refrigerator', { exact: true }) }).last();
    await fridge.locator('input[type=number]').first().fill('2');
    await fridge.getByRole('button', { name: 'Capture', exact: true }).click();
    await page.getByRole('button', { name: 'Capture photo' }).waitFor();
    await page.getByRole('button', { name: 'Capture photo' }).click();
    await page.getByRole('button', { name: 'Use Photo' }).click();
    await fridge.getByText('Photo verified').waitFor({ timeout: 30000 });
    console.log('BEFORE_SECOND_CHECKOUT:', (await page.locator('body').innerText()).slice(-2300));
    await page.getByRole('button', { name: 'Checkout Overview' }).click();
    await page.getByText('Review Pickup Details', { exact: true }).waitFor({ timeout: 30000 });
    console.log('SECOND_CHECKOUT:', (await page.locator('body').innerText()).slice(-1600));
    assert.match(await page.locator('body').innerText(), /₹2,984/);
    await page.screenshot({ path: path.join(output, 'employee-second-checkout-390.png'), fullPage: true });
    await page.getByRole('button', { name: 'Edit Details' }).click();
    await page.getByRole('button', { name: 'Add', exact: true }).waitFor();
    const fridgeBeforeResize = page.locator('div.rounded-2xl.bg-white').filter({ has: page.getByText('Double Door Refrigerator', { exact: true }) }).last();
    await fridgeBeforeResize.locator('input[type=number]').first().fill('1');
    await fridgeBeforeResize.getByText('1 of 1 verified').waitFor({ timeout: 15000 });
    await fridgeBeforeResize.locator('input[type=number]').first().fill('2');
    await fridgeBeforeResize.getByRole('button', { name: 'Capture', exact: true }).click();
    await page.getByRole('button', { name: 'Capture photo' }).waitFor();
    await page.getByRole('button', { name: 'Capture photo' }).click();
    await page.getByRole('button', { name: 'Use Photo' }).click();
    await fridgeBeforeResize.getByText('2 of 2 verified').waitFor({ timeout: 30000 });
    console.log('PIECE_RESIZE_RECOVER: removed second piece photo, preserved first, created and verified replacement slot');
    const firstGeyser = page.locator('div.rounded-2xl.bg-white').filter({ has: page.getByText('Geyser', { exact: true }) }).last();
    await firstGeyser.getByRole('button', { name: 'Add another Geyser entry' }).click();
    const geyserEntries = page.locator('div.rounded-2xl.bg-white').filter({ has: page.getByText('Geyser', { exact: true }) });
    await geyserEntries.nth(1).getByText('Capture one photo of each individual scrap product.').waitFor({ timeout: 15000 });
    await geyserEntries.nth(1).locator('input[type=number]').first().fill('1');
    await geyserEntries.nth(1).getByRole('button', { name: 'Capture', exact: true }).click();
    await page.getByRole('button', { name: 'Capture photo' }).waitFor();
    await page.getByRole('button', { name: 'Capture photo' }).click();
    await page.getByRole('button', { name: 'Use Photo' }).click();
    await geyserEntries.nth(1).getByText('Photo verified').waitFor({ timeout: 30000 });
    await page.getByRole('button', { name: 'Checkout Overview' }).click();
    await page.getByText('Review Pickup Details', { exact: true }).waitFor({ timeout: 30000 });
    console.log('THIRD_CHECKOUT:', (await page.locator('body').innerText()).slice(-1900));
    assert.match(await page.locator('body').innerText(), /₹3,484/);
    assert.equal(errors.length, 0, JSON.stringify(errors));
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Continue Pickup' }).click();
    await page.getByText('Review Pickup Details', { exact: true }).waitFor({ timeout: 15000 });
    assert.match(await page.locator('body').innerText(), /₹3,484/);
    await page.getByRole('button', { name: 'Edit Details' }).click();
    await page.getByText('Photo evidence · 5 of 5 items verified').waitFor({ timeout: 15000 });
    assert.match(await page.locator('body').innerText(), /₹3,484/);
    console.log('RESTART_RESTORED: five lines, saved rates and quantities, verified evidence, ₹3,484');
    await page.screenshot({ path: path.join(output, 'employee-restored-after-reload-390.png'), fullPage: true });
    await page.getByRole('button', { name: 'Checkout Overview' }).click();
    await page.getByText('Review Pickup Details', { exact: true }).waitFor({ timeout: 30000 });
    assert.match(await page.locator('body').innerText(), /₹3,484/);
    console.log('POST_RESTART_CHECKOUT: review ready at ₹3,484');
    await page.screenshot({ path: path.join(output, 'employee-third-checkout-390.png'), fullPage: true });
    console.log('CONSOLE_ERRORS:', JSON.stringify(errors));
    assert.equal(errors.length, 0, JSON.stringify(errors));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
