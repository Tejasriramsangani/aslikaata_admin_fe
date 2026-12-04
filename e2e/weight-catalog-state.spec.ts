import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const customerUrl = 'http://127.0.0.1:3100';
const backendUrl = 'http://127.0.0.1:4100/api/v1';
type Range = { _id?: string; id?: string; displayLabel: string; minGrams: number; maxGrams: number; isActive: boolean; isArchived?: boolean; revision?: number };
type State = { connected: boolean | null; events: Array<{ catalog?: string; revision?: number }> };

declare global {
  interface Window { __weightState?: State }
}

async function openCustomer(browser: Browser, onCatalogRequest: () => void): Promise<Page> {
  const customer = await browser.newPage({ viewport: { width: 390, height: 844 } });
  customer.on('request', (request) => { if (request.url().includes('/catalog/weight-ranges')) onCatalogRequest(); });
  await customer.addInitScript(() => {
    localStorage.setItem('aslikaata_onboarded', 'true');
    localStorage.setItem('aslikaata_location_set', 'true');
    localStorage.setItem('aslikaata_customer_location', JSON.stringify({
      areaName: 'Test Lane', city: 'Vijayawada', state: 'Andhra Pradesh', pincode: '520001',
      latitude: 16.506, longitude: 80.648, formattedAddress: '101 Test Lane, Vijayawada, Andhra Pradesh 520001', source: 'manual',
    }));
    window.__weightState = { connected: null, events: [] };
    window.addEventListener('aslikaata:catalog-socket-state', (event) => {
      window.__weightState!.connected = (event as CustomEvent<{ connected?: boolean }>).detail?.connected === true;
    });
    window.addEventListener('aslikaata:catalog-configuration-changed', (event) => {
      window.__weightState!.events.push((event as CustomEvent<{ catalog?: string; revision?: number }>).detail || {});
    });
  });
  await customer.goto(customerUrl);
  await customer.getByRole('textbox', { name: 'Mobile number' }).fill('9000000101');
  await customer.getByRole('button', { name: 'Continue' }).click();
  await customer.getByRole('button', { name: 'Fill' }).click();
  await customer.getByRole('button', { name: /verify & continue/i }).click();
  const request = customer.getByRole('button', { name: 'Request a pickup' });
  const personalize = customer.getByRole('heading', { name: "What's your name?" });
  await expect(personalize.or(request)).toBeVisible();
  if (await personalize.isVisible().catch(() => false)) await customer.getByRole('button', { name: 'Continue', exact: true }).click();
  await request.click();
  await expect(customer.getByRole('heading', { name: 'Estimated Weight' })).toBeVisible();
  return customer;
}

async function adminRanges(admin: Page): Promise<Range[]> {
  const result = await admin.evaluate(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/admin/catalog/weight-ranges`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('aslikaata_admin_access_token') || ''}` },
      signal: AbortSignal.timeout(30_000),
    });
    return { status: response.status, body: await response.json() };
  }, backendUrl);
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return result.body.data as Range[];
}

async function customerRanges(customer: Page): Promise<Range[]> {
  const result = await customer.evaluate(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/catalog/weight-ranges`, { signal: AbortSignal.timeout(30_000) });
    return { status: response.status, body: await response.json() };
  }, backendUrl);
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return result.body.data.ranges as Range[];
}

async function createRange(admin: Page, label: string, minKg: number, maxKg: number): Promise<string> {
  await admin.getByLabel('Display label').last().fill(label);
  await admin.getByLabel('Minimum (kg)').fill(String(minKg));
  await admin.getByLabel('Maximum (kg)').fill(String(maxKg));
  await admin.getByRole('button', { name: 'Add weight range' }).click();
  await expect(admin.getByRole('status')).toContainText('Weight range created.');
  const range = (await adminRanges(admin)).find((item) => item.displayLabel === label);
  expect(range).toBeTruthy();
  return String(range?._id || range?.id || '');
}

async function waitForCatalogChange(customer: Page, requestCount: () => number, oldEventCount: number, oldRequestCount: number) {
  await customer.waitForFunction((count) => {
    const events = window.__weightState?.events || [];
    return events.length > count && events[events.length - 1]?.catalog === 'weight-ranges';
  }, oldEventCount, { timeout: 30_000 });
  await expect.poll(requestCount, { timeout: 30_000 }).toBeGreaterThan(oldRequestCount);
}

async function capture(admin: Page, customer: Page, info: TestInfo, name: string) {
  const directory = info.outputPath('screenshots');
  await fs.mkdir(directory, { recursive: true });
  await customer.getByRole('heading', { name: 'Estimated Weight' }).scrollIntoViewIfNeeded();
  await Promise.all([
    admin.screenshot({ path: path.join(directory, `${name}-admin.png`), fullPage: true }),
    customer.screenshot({ path: path.join(directory, `${name}-customer.png`), fullPage: true }),
  ]);
}

test('@weight-catalog-selection invalidates stale selection and preserves other booking fields', async ({ page, browser }, info) => {
  if (info.project.name !== 'desktop-chrome') test.skip();
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(30_000);
  test.setTimeout(120_000);
  let catalogRequestCount = 0;
  const customer = await openCustomer(browser, () => { catalogRequestCount += 1; });
  const label = `Browser Selection ${Date.now()} 34.1-34.2 kg`;
  try {
    await page.goto('/weight-ranges');
    await expect(page.getByRole('heading', { name: 'Estimated Weight Ranges' })).toBeVisible();
    await expect.poll(() => customer.evaluate(() => window.__weightState?.connected), { timeout: 30_000 }).toBe(true);
    await capture(page, customer, info, '00-before-create');
    const events = await customer.evaluate(() => window.__weightState?.events.length || 0);
    const requests = catalogRequestCount;
    const rangeId = await createRange(page, label, 34.1, 34.2);
    await waitForCatalogChange(customer, () => catalogRequestCount, events, requests);
    const chip = customer.locator(`[data-weight-range-id="${rangeId}"]`);
    await expect(chip).toHaveText(label, { timeout: 30_000 });
    await capture(page, customer, info, '01-range-available');

    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    const addressHeading = customer.getByRole('heading', { name: 'Address' }).first();
    await expect(addressHeading).toBeVisible();
    const addressSection = customer.locator('section').filter({ has: addressHeading }).first();
    const addressBefore = await addressSection.innerText();
    const paperChip = customer.getByRole('button', { name: /Paper \/ Cardboard \/ Plastic/i }).first();
    const hadPaperChip = await paperChip.count() > 0;
    if (hadPaperChip && await paperChip.getAttribute('aria-pressed') !== 'true') await paperChip.click();
    const paperWasSelected = hadPaperChip ? await paperChip.getAttribute('aria-pressed') : null;
    await capture(page, customer, info, '02-before-invalidation');

    const deactivateEvents = await customer.evaluate(() => window.__weightState?.events.length || 0);
    const deactivateRequests = catalogRequestCount;
    await page.locator(`tr[data-weight-range-id="${rangeId}"]`).getByRole('button', { name: 'Deactivate' }).click();
    await expect(page.getByRole('status')).toContainText('Weight range deactivated.');
    await waitForCatalogChange(customer, () => catalogRequestCount, deactivateEvents, deactivateRequests);
    await expect(customer.getByText(/available estimated weight ranges changed\. please select a range again/i)).toBeVisible({ timeout: 30_000 });
    await expect(customer.locator('[data-weight-range-id][aria-pressed="true"]')).toHaveCount(0);
    expect(await addressSection.innerText()).toBe(addressBefore);
    if (paperWasSelected !== null) await expect(paperChip).toHaveAttribute('aria-pressed', paperWasSelected);
    await expect(customer.locator(`[data-weight-range-id="${rangeId}"]`)).toHaveCount(0);
    await capture(page, customer, info, '03-selection-invalidated');

    const reactivateEvents = await customer.evaluate(() => window.__weightState?.events.length || 0);
    const reactivateRequests = catalogRequestCount;
    await page.locator(`tr[data-weight-range-id="${rangeId}"]`).getByRole('button', { name: 'Activate' }).click();
    await expect(page.getByRole('status')).toContainText('Weight range activated.');
    await waitForCatalogChange(customer, () => catalogRequestCount, reactivateEvents, reactivateRequests);
    await expect(customer.locator(`[data-weight-range-id="${rangeId}"]`)).toHaveText(label, { timeout: 30_000 });
    await expect(customer.locator('[data-weight-range-id][aria-pressed="true"]')).toHaveCount(0);

    page.once('dialog', (dialog) => dialog.accept());
    await page.locator(`tr[data-weight-range-id="${rangeId}"]`).getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('status')).toContainText('permanently deleted');
    const activeRanges = await customerRanges(customer);
    expect(activeRanges.some((range) => (range._id || range.id) === rangeId)).toBe(false);
    await capture(page, customer, info, '04-cleaned-up');
  } finally {
    await customer.close();
  }
});

test('@weight-catalog-reconnect reconciles after offline Admin edit without manual refresh', async ({ page, browser }, info) => {
  if (info.project.name !== 'desktop-chrome') test.skip();
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(30_000);
  test.setTimeout(120_000);
  let catalogRequestCount = 0;
  const customer = await openCustomer(browser, () => { catalogRequestCount += 1; });
  const label = `Browser Offline ${Date.now()} 35.1-35.2 kg`;
  const updatedLabel = `${label} Reconciled`;
  let rangeId = '';
  try {
    await page.goto('/weight-ranges');
    await expect(page.getByRole('heading', { name: 'Estimated Weight Ranges' })).toBeVisible();
    await expect.poll(() => customer.evaluate(() => window.__weightState?.connected), { timeout: 30_000 }).toBe(true);
    await capture(page, customer, info, '00-before-create');
    const createdEvents = await customer.evaluate(() => window.__weightState?.events.length || 0);
    const createdRequests = catalogRequestCount;
    rangeId = await createRange(page, label, 35.1, 35.2);
    await waitForCatalogChange(customer, () => catalogRequestCount, createdEvents, createdRequests);
    await expect(customer.locator(`[data-weight-range-id="${rangeId}"]`)).toHaveText(label, { timeout: 30_000 });

    await capture(page, customer, info, '01-before-offline');
    const requestCountBeforeReconnect = catalogRequestCount;
    await capture(page, customer, info, '01-before-disconnect');
    await customer.context().setOffline(true);
    await expect.poll(() => customer.evaluate(() => navigator.onLine)).toBe(false);
    await expect.poll(() => customer.evaluate(() => window.__weightState?.connected), { timeout: 30_000 }).toBe(false);

    const row = page.locator(`tr[data-weight-range-id="${rangeId}"]`);
    await capture(page, customer, info, '02-before-admin-edit-offline');
    await row.getByRole('button', { name: 'Edit' }).click();
    await row.getByLabel('Display label').fill(updatedLabel);
    await row.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('status')).toContainText('Weight range updated.');
    expect((await adminRanges(page)).find((range) => (range._id || range.id) === rangeId)?.displayLabel).toBe(updatedLabel);
    await expect(customer.locator(`[data-weight-range-id="${rangeId}"]`)).toHaveText(label);
    await capture(page, customer, info, '02-admin-edited-customer-offline');

    await customer.context().setOffline(false);
    await expect.poll(() => customer.evaluate(() => navigator.onLine)).toBe(true);
    await expect.poll(() => customer.evaluate(() => window.__weightState?.connected), { timeout: 30_000 }).toBe(true);
    await expect(customer.locator(`[data-weight-range-id="${rangeId}"]`)).toHaveText(updatedLabel, { timeout: 30_000 });
    await expect.poll(() => catalogRequestCount, { timeout: 30_000 }).toBeGreaterThan(requestCountBeforeReconnect);
    const reconciled = await customerRanges(customer);
    expect(reconciled.find((range) => (range._id || range.id) === rangeId)?.displayLabel).toBe(updatedLabel);
    await capture(page, customer, info, '03-after-reconnect-reconciliation');

    page.once('dialog', (dialog) => dialog.accept());
    await page.locator(`tr[data-weight-range-id="${rangeId}"]`).getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('status')).toContainText('permanently deleted');
    await expect(customer.locator(`[data-weight-range-id="${rangeId}"]`)).toHaveCount(0, { timeout: 30_000 });
  } finally {
    await customer.context().setOffline(false).catch(() => undefined);
    await customer.close();
  }
});
