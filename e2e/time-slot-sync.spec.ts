import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const customerUrl = 'http://127.0.0.1:3100';
const backendUrl = 'http://127.0.0.1:4100/api/v1';
type Slot = { _id?: string; id?: string; displayLabel: string; startTime: string; endTime: string; maxPickups: number; isActive?: boolean; isArchived?: boolean };
type SocketState = { connected: boolean | null; events: Array<{ catalog?: string; revision?: number }> };

declare global { interface Window { __slotSync?: SocketState } }

async function openCustomer(browser: Browser, onSlotRequest: () => void): Promise<Page> {
  const customer = await browser.newPage({ viewport: { width: 390, height: 844 } });
  customer.on('request', (request) => { if (request.url().includes('/catalog/slots')) onSlotRequest(); });
  await customer.addInitScript(() => {
    localStorage.setItem('aslikaata_onboarded', 'true');
    localStorage.setItem('aslikaata_location_set', 'true');
    localStorage.setItem('aslikaata_customer_location', JSON.stringify({
      areaName: 'Test Lane', city: 'Vijayawada', state: 'Andhra Pradesh', pincode: '520001',
      latitude: 16.506, longitude: 80.648, formattedAddress: '101 Test Lane, Vijayawada, Andhra Pradesh 520001', source: 'manual',
    }));
    window.__slotSync = { connected: null, events: [] };
    window.addEventListener('aslikaata:catalog-socket-state', (event) => {
      window.__slotSync!.connected = (event as CustomEvent<{ connected?: boolean }>).detail?.connected === true;
    });
    window.addEventListener('aslikaata:catalog-configuration-changed', (event) => {
      window.__slotSync!.events.push((event as CustomEvent<{ catalog?: string; revision?: number }>).detail || {});
    });
  });
  await customer.goto(customerUrl);
  await customer.getByRole('textbox', { name: 'Mobile number' }).fill('9000000101');
  await customer.getByRole('button', { name: 'Continue' }).click();
  await customer.getByRole('button', { name: 'Fill' }).click();
  const request = customer.getByRole('button', { name: 'Schedule Pickup' });
  const personalize = customer.getByRole('heading', { name: "What's your name?" });
  await expect(personalize.or(request)).toBeVisible();
  if (await personalize.isVisible().catch(() => false)) {
    await customer.getByRole('textbox', { name: 'Full name' }).fill('E2E Verified Customer');
    await customer.getByRole('button', { name: 'Continue', exact: true }).click();
  }
  await request.click();
  await expect(customer.getByRole('heading', { name: 'Estimated Weight' })).toBeVisible();
  await customer.getByRole('heading', { name: 'Time' }).scrollIntoViewIfNeeded();
  return customer;
}

async function adminSlots(admin: Page): Promise<Slot[]> {
  const result = await admin.evaluate(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/admin/catalog/slots`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('aslikaata_admin_access_token') || ''}` },
      signal: AbortSignal.timeout(30_000),
    });
    return { status: response.status, body: await response.json() };
  }, backendUrl);
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return result.body.data as Slot[];
}

async function customerSlots(customer: Page): Promise<Slot[]> {
  const result = await customer.evaluate(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/catalog/slots`, { signal: AbortSignal.timeout(30_000) });
    return { status: response.status, body: await response.json() };
  }, backendUrl);
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return (Array.isArray(result.body.data) ? result.body.data : result.body.data.slots) as Slot[];
}

function minutes(time: string): number {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

function nextOpenQuarterHour(slots: Slot[]): { start: string; end: string } {
  const active = slots.filter((slot) => slot.isActive !== false && slot.isArchived !== true);
  for (let startMinutes = 0; startMinutes < 24 * 60 - 15; startMinutes += 15) {
    const endMinutes = startMinutes + 15;
    const overlaps = active.some((slot) => minutes(slot.startTime) < endMinutes && minutes(slot.endTime) > startMinutes);
    if (!overlaps) {
      const time = (value: number) => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
      return { start: time(startMinutes), end: time(endMinutes) };
    }
  }
  throw new Error('No 15-minute gap found in the active time slot catalog.');
}

function canonical(time: string): string {
  const [hour, minute] = time.split(':').map(Number);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')}${suffix}`;
}

async function capture(admin: Page, customer: Page, info: TestInfo, label: string) {
  const directory = info.outputPath('screenshots');
  await fs.mkdir(directory, { recursive: true });
  await customer.getByRole('heading', { name: 'Time' }).scrollIntoViewIfNeeded();
  await Promise.all([
    admin.screenshot({ path: path.join(directory, `${label}-admin.png`), fullPage: true }),
    customer.screenshot({ path: path.join(directory, `${label}-customer.png`), fullPage: true }),
  ]);
}

test('@time-slot-sync Admin slot mutations update mounted Customer booking', async ({ page, browser }, info) => {
  if (info.project.name !== 'desktop-chrome') test.skip();
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(30_000);
  test.setTimeout(120_000);
  let customerSlotRequests = 0;
  const customer = await openCustomer(browser, () => { customerSlotRequests += 1; });
  let slotId = '';
  try {
    await page.goto('/scheduling');
    await expect(page.getByRole('main').getByRole('heading', { name: 'Pickup Scheduling' })).toBeVisible();
    await expect.poll(() => customer.evaluate(() => window.__slotSync?.connected), { timeout: 30_000 }).toBe(true);
    await capture(page, customer, info, '00-before-create');

    const existing = await adminSlots(page);
    const range = nextOpenQuarterHour(existing);
    const expectedLabel = `${canonical(range.start)} - ${canonical(range.end)}`;
    const oldEventCount = await customer.evaluate(() => window.__slotSync?.events.length || 0);
    const oldRequestCount = customerSlotRequests;
    await page.getByLabel('Start').fill(range.start);
    await page.getByLabel('End').fill(range.end);
    await page.getByLabel('Capacity').fill('5');
    await page.getByRole('button', { name: 'Add slot' }).click();
    await expect(page.getByRole('status')).toContainText('Pickup slot created.');

    const persisted = (await adminSlots(page)).find((slot) => slot.displayLabel === expectedLabel);
    expect(persisted, 'created slot must persist in the Admin API').toBeTruthy();
    slotId = String(persisted?._id || persisted?.id || '');
    expect(slotId).toBeTruthy();
    expect(persisted?.maxPickups).toBe(5);
    await customer.waitForFunction((count) => {
      const events = window.__slotSync?.events || [];
      return events.length > count && events[events.length - 1]?.catalog === 'time-slots';
    }, oldEventCount, { timeout: 30_000 });
    await expect.poll(() => customerSlotRequests, { timeout: 30_000 }).toBeGreaterThan(oldRequestCount);
    const customerCatalog = await customerSlots(customer);
    const customerSlot = customerCatalog.find((slot) => (slot._id || slot.id) === slotId);
    expect(customerSlot?.displayLabel).toBe(expectedLabel);
    expect(customerCatalog.map((slot) => minutes(slot.startTime))).toEqual([...customerCatalog.map((slot) => minutes(slot.startTime))].sort((a, b) => a - b));
    expect(customerCatalog.every((slot) => /^\d{1,2}:\d{2}(AM|PM) - \d{1,2}:\d{2}(AM|PM)$/.test(slot.displayLabel))).toBe(true);
    const rendered = await customer.locator('[data-time-slot-id]').evaluateAll((nodes) => nodes.map((node) => ({ id: node.getAttribute('data-time-slot-id'), label: node.textContent?.trim() })));
    expect(rendered.map((slot) => slot.id)).toEqual(customerCatalog.map((slot) => slot._id || slot.id));
    expect(rendered.map((slot) => slot.label)).toEqual(customerCatalog.map((slot) => slot.displayLabel));
    await expect(customer.locator(`[data-time-slot-id="${slotId}"]`)).toHaveText(expectedLabel, { timeout: 30_000 });
    await capture(page, customer, info, '01-after-create-sync');

    const deleteEvents = await customer.evaluate(() => window.__slotSync?.events.length || 0);
    const deleteRequests = customerSlotRequests;
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator(`tr[data-time-slot-id="${slotId}"]`).getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('status')).toContainText('permanently deleted');
    await customer.waitForFunction((count) => {
      const events = window.__slotSync?.events || [];
      return events.length > count && events[events.length - 1]?.catalog === 'time-slots';
    }, deleteEvents, { timeout: 30_000 });
    await expect.poll(() => customerSlotRequests, { timeout: 30_000 }).toBeGreaterThan(deleteRequests);
    await expect(customer.locator(`[data-time-slot-id="${slotId}"]`)).toHaveCount(0, { timeout: 30_000 });
    expect((await adminSlots(page)).some((slot) => (slot._id || slot.id) === slotId)).toBe(false);
    expect((await customerSlots(customer)).some((slot) => (slot._id || slot.id) === slotId)).toBe(false);
    await capture(page, customer, info, '02-after-delete-sync');
  } finally {
    await customer.close();
  }
});
