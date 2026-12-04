import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const customerUrl = 'http://127.0.0.1:3100';
const backendUrl = 'http://127.0.0.1:4100/api/v1';

type CatalogRange = {
  _id?: string;
  id?: string;
  displayLabel: string;
  minGrams: number;
  maxGrams: number;
  isActive: boolean;
  isArchived?: boolean;
};

type BrowserDiagnostics = {
  socketConnected: boolean | null;
  catalogEvents: Array<{ catalog?: string; revision?: number }>;
};

declare global {
  interface Window {
    __weightCatalogDiagnostics?: BrowserDiagnostics;
  }
}

async function openCustomer(browser: Browser, onCreated: (page: Page) => void): Promise<Page> {
  const customer = await browser.newPage({ viewport: { width: 390, height: 844 } });
  onCreated(customer);
  await customer.addInitScript(() => {
    localStorage.setItem('aslikaata_onboarded', 'true');
    localStorage.setItem('aslikaata_location_set', 'true');
    localStorage.setItem('aslikaata_customer_location', JSON.stringify({
      areaName: 'Test Lane', city: 'Vijayawada', state: 'Andhra Pradesh', pincode: '520001',
      latitude: 16.506, longitude: 80.648, formattedAddress: '101 Test Lane, Vijayawada, Andhra Pradesh 520001', source: 'manual',
    }));
    window.__weightCatalogDiagnostics = { socketConnected: null, catalogEvents: [] };
    window.addEventListener('aslikaata:catalog-socket-state', (event) => {
      window.__weightCatalogDiagnostics!.socketConnected = (event as CustomEvent<{ connected?: boolean }>).detail?.connected === true;
    });
    window.addEventListener('aslikaata:catalog-configuration-changed', (event) => {
      window.__weightCatalogDiagnostics!.catalogEvents.push((event as CustomEvent<{ catalog?: string; revision?: number }>).detail || {});
    });
  });
  await customer.goto(customerUrl);
  await customer.getByRole('textbox', { name: 'Mobile number' }).fill('9000000101');
  await customer.getByRole('button', { name: 'Continue' }).click();
  await customer.getByRole('button', { name: 'Fill' }).click();
  await customer.getByRole('button', { name: /verify & continue/i }).click();
  const requestButton = customer.getByRole('button', { name: 'Request a pickup' });
  const personalizationHeading = customer.getByRole('heading', { name: "What's your name?" });
  await expect(personalizationHeading.or(requestButton)).toBeVisible();
  if (await personalizationHeading.isVisible().catch(() => false)) {
    await customer.getByRole('button', { name: 'Continue', exact: true }).click();
  }
  await requestButton.click();
  await expect(customer.getByRole('heading', { name: 'Estimated Weight' })).toBeVisible();
  await customer.getByRole('heading', { name: 'Estimated Weight' }).scrollIntoViewIfNeeded();
  return customer;
}

function listenForDiagnostics(page: Page) {
  const events: string[] = [];
  const catalogRequests: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') events.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => events.push(`pageerror: ${error.message}`));
  page.on('requestfailed', (request) => events.push(`requestfailed: ${request.method()} ${request.url()} ${request.failure()?.errorText || ''}`));
  page.on('response', (response) => {
    if (response.status() >= 400) events.push(`http ${response.status()}: ${response.request().method()} ${response.url()}`);
  });
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith('http://127.0.0.1:4100/')) requests.push(`${request.method()} ${request.url()}`);
    if (request.url().includes('/catalog/weight-ranges')) catalogRequests.push(`${request.method()} ${request.url()}`);
  });
  return { events, requests, catalogRequests };
}

async function adminRanges(admin: Page): Promise<CatalogRange[]> {
  const response = await admin.evaluate(async (baseUrl) => {
    const result = await fetch(`${baseUrl}/admin/catalog/weight-ranges`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('aslikaata_admin_access_token') || ''}` },
      signal: AbortSignal.timeout(30_000),
    });
    return { status: result.status, body: await result.json() };
  }, backendUrl);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  expect(Array.isArray(response.body.data), JSON.stringify(response.body)).toBe(true);
  return response.body.data as CatalogRange[];
}

async function customerRanges(customer: Page): Promise<CatalogRange[]> {
  const response = await customer.evaluate(async (baseUrl) => {
    const result = await fetch(`${baseUrl}/catalog/weight-ranges`, { signal: AbortSignal.timeout(30_000) });
    return { status: result.status, body: await result.json() };
  }, backendUrl);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  expect(Array.isArray(response.body.data?.ranges), JSON.stringify(response.body)).toBe(true);
  return response.body.data.ranges as CatalogRange[];
}

async function assertCatalogsAndChipsMatch(admin: Page, customer: Page): Promise<void> {
  const adminCatalog = (await adminRanges(admin)).filter((range) => range.isActive && !range.isArchived);
  const customerCatalog = await customerRanges(customer);
  const chips = await customer.locator('[data-weight-range-id]').evaluateAll((nodes) => nodes.map((node) => ({
    id: node.getAttribute('data-weight-range-id'), label: node.textContent?.trim(),
  })));
  const adminIds = adminCatalog.map((range) => range._id || range.id);
  expect(customerCatalog.map((range) => range._id || range.id)).toEqual(adminIds);
  expect(customerCatalog.map((range) => range.displayLabel)).toEqual(adminCatalog.map((range) => range.displayLabel));
  expect(chips.map((chip) => chip.id)).toEqual(adminIds);
  expect(chips.map((chip) => chip.label)).toEqual(adminCatalog.map((range) => range.displayLabel));
}

async function capturePair(admin: Page, customer: Page, testInfo: TestInfo, name: string): Promise<void> {
  const directory = testInfo.outputPath('screenshots');
  await fs.mkdir(directory, { recursive: true });
  await customer.getByRole('heading', { name: 'Estimated Weight' }).scrollIntoViewIfNeeded();
  await Promise.all([
    admin.screenshot({ path: path.join(directory, `${name}-admin.png`), fullPage: true }),
    customer.screenshot({ path: path.join(directory, `${name}-customer.png`), fullPage: true }),
  ]);
}

test('@weight-catalog-smoke authenticated standalone Socket.IO create, edit, deactivate', async ({ page, browser }, testInfo: TestInfo) => {
  if (testInfo.project.name !== 'desktop-chrome') test.skip();
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(30_000);
  test.setTimeout(120_000);

  const adminDiagnostics = listenForDiagnostics(page);
  let customer: Page | undefined;
  let customerDiagnostics: ReturnType<typeof listenForDiagnostics> | undefined;
  try {
    await test.step('Open authenticated Admin and customer Estimated Weight on isolated backend', async () => {
      customer = await openCustomer(browser, (customerPage) => { customerDiagnostics = listenForDiagnostics(customerPage); });
      await page.goto('/weight-ranges');
      await expect(page.getByRole('heading', { name: 'Estimated Weight Ranges' })).toBeVisible();
      await expect(customer.getByRole('heading', { name: 'Estimated Weight' })).toBeVisible();
      await expect.poll(() => customer!.evaluate(() => window.__weightCatalogDiagnostics?.socketConnected), { timeout: 30_000 }).toBe(true);
      expect(adminDiagnostics.requests.some((request) => request.startsWith('GET http://127.0.0.1:4100/'))).toBe(true);
      expect(customerDiagnostics!.requests.some((request) => request.startsWith('GET http://127.0.0.1:4100/'))).toBe(true);
      await assertCatalogsAndChipsMatch(page, customer);
    });

    const runId = Date.now();
    const label = `Browser Smoke ${runId} 32.5-33.5 kg`;
    const editedLabel = `Browser Smoke Edited ${runId} 32.5-33.5 kg`;
    let rangeId = '';
    await test.step('Create persists and synchronizes by authenticated Socket.IO event', async () => {
      const oldEvents = await customer!.evaluate(() => window.__weightCatalogDiagnostics?.catalogEvents.length || 0);
      const oldRequests = customerDiagnostics!.catalogRequests.length;
      await page.getByLabel('Display label').last().fill(label);
      await page.getByLabel('Minimum (kg)').fill('32.5');
      await page.getByLabel('Maximum (kg)').fill('33.5');
      await page.getByRole('button', { name: 'Add weight range' }).click();
      await expect(page.getByRole('status')).toContainText('Weight range created.');
      await capturePair(page, customer!, testInfo, '01-created');
      const persisted = (await adminRanges(page)).find((range) => range.displayLabel === label);
      expect(persisted, 'created range must be present in Admin API').toBeTruthy();
      rangeId = String(persisted?._id || persisted?.id || '');
      expect(rangeId).toBeTruthy();
      await customer!.waitForFunction((previous) => {
        const diag = window.__weightCatalogDiagnostics;
        const events = diag?.catalogEvents || [];
        return events.length > previous && events[events.length - 1]?.catalog === 'weight-ranges';
      }, oldEvents, { timeout: 30_000 });
      const event = await customer!.evaluate(() => {
        const events = window.__weightCatalogDiagnostics?.catalogEvents || [];
        return events[events.length - 1];
      });
      expect(event?.revision).toBeGreaterThan(0);
      await expect.poll(() => customerDiagnostics!.catalogRequests.length, { timeout: 30_000 }).toBeGreaterThan(oldRequests);
      await expect(customer!.locator(`[data-weight-range-id="${rangeId}"]`)).toHaveText(label, { timeout: 30_000 });
      const customerCatalog = await customerRanges(customer!);
      expect(customerCatalog.some((range) => (range._id || range.id) === rangeId && range.displayLabel === label)).toBe(true);
      await assertCatalogsAndChipsMatch(page, customer!);
    });

    await test.step('Edit keeps stable range ID and automatically updates customer chip', async () => {
      const oldEvents = await customer!.evaluate(() => window.__weightCatalogDiagnostics?.catalogEvents.length || 0);
      const oldRequests = customerDiagnostics!.catalogRequests.length;
      const row = page.locator(`tr[data-weight-range-id="${rangeId}"]`);
      await row.getByRole('button', { name: 'Edit' }).click();
      await row.getByLabel('Display label').fill(editedLabel);
      await row.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('status')).toContainText('Weight range updated.');
      const persisted = (await adminRanges(page)).find((range) => (range._id || range.id) === rangeId);
      expect(persisted?.displayLabel).toBe(editedLabel);
      await customer!.waitForFunction((previous) => {
        const diag = window.__weightCatalogDiagnostics;
        const events = diag?.catalogEvents || [];
        return events.length > previous && events[events.length - 1]?.catalog === 'weight-ranges';
      }, oldEvents, { timeout: 30_000 });
      await expect.poll(() => customerDiagnostics!.catalogRequests.length, { timeout: 30_000 }).toBeGreaterThan(oldRequests);
      await expect(customer!.locator(`[data-weight-range-id="${rangeId}"]`)).toHaveText(editedLabel, { timeout: 30_000 });
      await assertCatalogsAndChipsMatch(page, customer!);
      await capturePair(page, customer!, testInfo, '02-edited-label');
    });

    await test.step('Edit numeric boundaries and automatically reorder customer chips', async () => {
      const oldEvents = await customer!.evaluate(() => window.__weightCatalogDiagnostics?.catalogEvents.length || 0);
      const oldRequests = customerDiagnostics!.catalogRequests.length;
      const row = page.locator(`tr[data-weight-range-id="${rangeId}"]`);
      await row.getByRole('button', { name: 'Edit' }).click();
      await row.getByLabel('Minimum weight in kilograms').fill('36');
      await row.getByLabel('Maximum weight in kilograms').fill('37');
      await row.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('status')).toContainText('Weight range updated.');
      const persisted = (await adminRanges(page)).find((range) => (range._id || range.id) === rangeId);
      expect([persisted?.minGrams, persisted?.maxGrams]).toEqual([36_000, 37_000]);
      await customer!.waitForFunction((previous) => {
        const events = window.__weightCatalogDiagnostics?.catalogEvents || [];
        return events.length > previous && events[events.length - 1]?.catalog === 'weight-ranges';
      }, oldEvents, { timeout: 30_000 });
      await expect.poll(() => customerDiagnostics!.catalogRequests.length, { timeout: 30_000 }).toBeGreaterThan(oldRequests);
      await expect(customer!.locator(`[data-weight-range-id="${rangeId}"]`)).toHaveText(editedLabel, { timeout: 30_000 });
      await assertCatalogsAndChipsMatch(page, customer!);
      await capturePair(page, customer!, testInfo, '03-edited-boundaries');
    });

    await test.step('Deactivate persists and automatically removes the customer chip', async () => {
      const oldEvents = await customer!.evaluate(() => window.__weightCatalogDiagnostics?.catalogEvents.length || 0);
      const oldRequests = customerDiagnostics!.catalogRequests.length;
      await page.locator(`tr[data-weight-range-id="${rangeId}"]`).getByRole('button', { name: 'Deactivate' }).click();
      await expect(page.getByRole('status')).toContainText('Weight range deactivated.');
      const persisted = (await adminRanges(page)).find((range) => (range._id || range.id) === rangeId);
      expect(persisted?.isActive).toBe(false);
      await customer!.waitForFunction((previous) => {
        const diag = window.__weightCatalogDiagnostics;
        const events = diag?.catalogEvents || [];
        return events.length > previous && events[events.length - 1]?.catalog === 'weight-ranges';
      }, oldEvents, { timeout: 30_000 });
      await expect.poll(() => customerDiagnostics!.catalogRequests.length, { timeout: 30_000 }).toBeGreaterThan(oldRequests);
      await expect(customer!.locator(`[data-weight-range-id="${rangeId}"]`)).toHaveCount(0, { timeout: 30_000 });
      await expect.poll(() => customerRanges(customer!).then((ranges) => ranges.some((range) => (range._id || range.id) === rangeId)), { timeout: 30_000 }).toBe(false);
      await assertCatalogsAndChipsMatch(page, customer!);
      await capturePair(page, customer!, testInfo, '04-deactivated');
    });

    const diagnostics = {
      runId,
      rangeId,
      createdLabel: label,
      editedLabel,
      customer: await customer!.evaluate(() => window.__weightCatalogDiagnostics),
      adminRequests: adminDiagnostics.requests,
      customerRequests: customerDiagnostics?.requests,
      customerCatalogRequests: customerDiagnostics?.catalogRequests,
      adminErrors: adminDiagnostics.events,
      customerErrors: customerDiagnostics?.events,
    };
    const diagnosticsPath = testInfo.outputPath('smoke-diagnostics.json');
    await fs.mkdir(path.dirname(diagnosticsPath), { recursive: true });
    await fs.writeFile(diagnosticsPath, JSON.stringify(diagnostics, null, 2), 'utf8');
    await testInfo.attach('weight-catalog-smoke-diagnostics', {
      body: Buffer.from(JSON.stringify(diagnostics, null, 2)),
      contentType: 'application/json',
    });
    await Promise.all([
      page.screenshot({ path: testInfo.outputPath('smoke-admin.png'), fullPage: true }),
      customer!.screenshot({ path: testInfo.outputPath('smoke-customer.png'), fullPage: true }),
    ]);
  } catch (error) {
    const diagnostics = {
      customer: customer ? await customer.evaluate(() => window.__weightCatalogDiagnostics).catch(() => null) : null,
      adminRequests: adminDiagnostics.requests,
      customerRequests: customerDiagnostics?.requests,
      adminErrors: adminDiagnostics.events,
      customerErrors: customerDiagnostics?.events,
      error: error instanceof Error ? error.stack : String(error),
    };
    await testInfo.attach('weight-catalog-smoke-failure-diagnostics', { body: Buffer.from(JSON.stringify(diagnostics, null, 2)), contentType: 'application/json' });
    await Promise.all([
      page.screenshot({ path: testInfo.outputPath('failure-admin.png'), fullPage: true }).catch(() => undefined),
      customer?.screenshot({ path: testInfo.outputPath('failure-customer.png'), fullPage: true }).catch(() => undefined),
    ]);
    throw error;
  } finally {
    await customer?.close();
  }
});
