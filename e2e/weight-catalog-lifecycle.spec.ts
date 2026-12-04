import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const customerUrl = 'http://127.0.0.1:3100';
const backendUrl = 'http://127.0.0.1:4100/api/v1';

type Range = { _id?: string; id?: string; displayLabel: string; minGrams: number; maxGrams: number; isActive: boolean; isArchived?: boolean };
type CatalogEvent = { catalog?: string; revision?: number };

declare global {
  interface Window {
    __weightLifecycle?: { socketConnected: boolean | null; events: CatalogEvent[] };
  }
}

async function openCustomer(browser: Browser, onRequest: (url: string) => void): Promise<Page> {
  const customer = await browser.newPage({ viewport: { width: 390, height: 844 } });
  customer.on('request', (request) => { if (request.url().includes('/catalog/weight-ranges')) onRequest(request.url()); });
  await customer.addInitScript(() => {
    localStorage.setItem('aslikaata_onboarded', 'true');
    localStorage.setItem('aslikaata_location_set', 'true');
    localStorage.setItem('aslikaata_customer_location', JSON.stringify({
      areaName: 'Test Lane', city: 'Vijayawada', state: 'Andhra Pradesh', pincode: '520001',
      latitude: 16.506, longitude: 80.648, formattedAddress: '101 Test Lane, Vijayawada, Andhra Pradesh 520001', source: 'manual',
    }));
    window.__weightLifecycle = { socketConnected: null, events: [] };
    window.addEventListener('aslikaata:catalog-socket-state', (event) => {
      window.__weightLifecycle!.socketConnected = (event as CustomEvent<{ connected?: boolean }>).detail?.connected === true;
    });
    window.addEventListener('aslikaata:catalog-configuration-changed', (event) => {
      window.__weightLifecycle!.events.push((event as CustomEvent<CatalogEvent>).detail || {});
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

async function capture(admin: Page, customer: Page, info: TestInfo, name: string) {
  const directory = info.outputPath('screenshots');
  await fs.mkdir(directory, { recursive: true });
  await customer.getByRole('heading', { name: 'Estimated Weight' }).scrollIntoViewIfNeeded();
  await Promise.all([
    admin.screenshot({ path: path.join(directory, `${name}-admin.png`), fullPage: true }),
    customer.screenshot({ path: path.join(directory, `${name}-customer.png`), fullPage: true }),
  ]);
}

test('@weight-catalog-lifecycle activate, archive, restore and delete synchronize', async ({ page, browser }, info) => {
  if (info.project.name !== 'desktop-chrome') test.skip();
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(30_000);
  test.setTimeout(120_000);

  const customerRequests: string[] = [];
  const customer = await openCustomer(browser, (url) => customerRequests.push(url));
  const label = `Browser Lifecycle ${Date.now()} 33.1-33.2 kg`;
  let rangeId = '';
  try {
    await page.goto('/weight-ranges');
    await expect(page.getByRole('heading', { name: 'Estimated Weight Ranges' })).toBeVisible();
    await expect.poll(() => customer.evaluate(() => window.__weightLifecycle?.socketConnected), { timeout: 30_000 }).toBe(true);

    await capture(page, customer, info, '00-before-create');
    const createEventCount = await customer.evaluate(() => window.__weightLifecycle?.events.length || 0);
    const createRequestCount = customerRequests.length;
    await page.getByLabel('Display label').last().fill(label);
    await page.getByLabel('Minimum (kg)').fill('33.1');
    await page.getByLabel('Maximum (kg)').fill('33.2');
    await page.getByRole('button', { name: 'Add weight range' }).click();
    await expect(page.getByRole('status')).toContainText('Weight range created.');
    const created = (await adminRanges(page)).find((range) => range.displayLabel === label);
    expect(created?.isActive).toBe(true);
    rangeId = String(created?._id || created?.id || '');
    expect(rangeId).toBeTruthy();
    await capture(page, customer, info, '01-created');

    const waitForChange = async (eventsBefore: number, requestsBefore: number) => {
      await customer.waitForFunction((count) => {
        const events = window.__weightLifecycle?.events || [];
        return events.length > count && events[events.length - 1]?.catalog === 'weight-ranges';
      }, eventsBefore, { timeout: 30_000 });
      await expect.poll(() => customerRequests.length, { timeout: 30_000 }).toBeGreaterThan(requestsBefore);
    };

    await waitForChange(createEventCount, createRequestCount);
    await expect(customer.locator(`[data-weight-range-id="${rangeId}"]`)).toHaveText(label, { timeout: 30_000 });
    await expect.poll(() => customerRanges(customer).then((ranges) => ranges.some((range) => (range._id || range.id) === rangeId))).toBe(true);
    await capture(page, customer, info, '02-customer-visible');

    await capture(page, customer, info, '02-before-deactivate');
    const deactivateEvents = await customer.evaluate(() => window.__weightLifecycle?.events.length || 0);
    const deactivateRequests = customerRequests.length;
    await page.locator(`tr[data-weight-range-id="${rangeId}"]`).getByRole('button', { name: 'Deactivate' }).click();
    await expect(page.getByRole('status')).toContainText('Weight range deactivated.');
    await waitForChange(deactivateEvents, deactivateRequests);
    await expect(customer.locator(`[data-weight-range-id="${rangeId}"]`)).toHaveCount(0, { timeout: 30_000 });
    expect((await adminRanges(page)).find((range) => (range._id || range.id) === rangeId)?.isActive).toBe(false);
    await capture(page, customer, info, '03-deactivated');

    await capture(page, customer, info, '03-before-reactivate');
    const activateEvents = await customer.evaluate(() => window.__weightLifecycle?.events.length || 0);
    const activateRequests = customerRequests.length;
    await page.locator(`tr[data-weight-range-id="${rangeId}"]`).getByRole('button', { name: 'Activate' }).click();
    await expect(page.getByRole('status')).toContainText('Weight range activated.');
    await waitForChange(activateEvents, activateRequests);
    await expect(customer.locator(`[data-weight-range-id="${rangeId}"]`)).toHaveText(label, { timeout: 30_000 });
    expect((await adminRanges(page)).find((range) => (range._id || range.id) === rangeId)?.isActive).toBe(true);
    await capture(page, customer, info, '04-reactivated');

    await capture(page, customer, info, '04-before-archive');
    const archiveEvents = await customer.evaluate(() => window.__weightLifecycle?.events.length || 0);
    const archiveRequests = customerRequests.length;
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator(`tr[data-weight-range-id="${rangeId}"]`).getByRole('button', { name: 'Archive' }).click();
    await expect(page.getByRole('status')).toContainText('Weight range archived.');
    await waitForChange(archiveEvents, archiveRequests);
    await expect(customer.locator(`[data-weight-range-id="${rangeId}"]`)).toHaveCount(0, { timeout: 30_000 });
    expect((await adminRanges(page)).find((range) => (range._id || range.id) === rangeId)?.isArchived).toBe(true);
    await capture(page, customer, info, '05-archived');

    await capture(page, customer, info, '05-before-restore');
    const restoreEvents = await customer.evaluate(() => window.__weightLifecycle?.events.length || 0);
    const restoreRequests = customerRequests.length;
    await page.locator(`tr[data-weight-range-id="${rangeId}"]`).getByRole('button', { name: 'Restore' }).click();
    await expect(page.getByRole('status')).toContainText('Weight range restored as inactive.');
    await waitForChange(restoreEvents, restoreRequests);
    const restored = (await adminRanges(page)).find((range) => (range._id || range.id) === rangeId);
    expect(restored?.isArchived ?? false).toBe(false);
    expect(restored?.isActive).toBe(false);
    await expect(customer.locator(`[data-weight-range-id="${rangeId}"]`)).toHaveCount(0);
    await capture(page, customer, info, '06-restored-inactive');

    await capture(page, customer, info, '06-before-delete');
    const deleteEvents = await customer.evaluate(() => window.__weightLifecycle?.events.length || 0);
    const deleteRequests = customerRequests.length;
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator(`tr[data-weight-range-id="${rangeId}"]`).getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('status')).toContainText('permanently deleted');
    await waitForChange(deleteEvents, deleteRequests);
    await expect(page.locator(`tr[data-weight-range-id="${rangeId}"]`)).toHaveCount(0);
    expect((await adminRanges(page)).some((range) => (range._id || range.id) === rangeId)).toBe(false);
    expect((await customerRanges(customer)).some((range) => (range._id || range.id) === rangeId)).toBe(false);
    await capture(page, customer, info, '07-deleted');
  } finally {
    await customer.close();
  }
});
