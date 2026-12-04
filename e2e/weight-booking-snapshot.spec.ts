import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const customerUrl = 'http://127.0.0.1:3100';
const backendUrl = 'http://127.0.0.1:4100/api/v1';
type WeightRange = { _id?: string; id?: string; displayLabel: string; minGrams: number; maxGrams: number; revision: number; isActive: boolean };
type Pickup = { _id: string; pickupCode: string; estimatedWeightRangeId: string; estimatedWeightSnapshot: Record<string, unknown>; status: string; scheduledDate?: string; timeSlotId?: string; settlementPreference?: 'CASH' | 'UPI' | 'DONATE'; customerUpiId?: string | null; donationRecipientId?: string | null };
type TimeSlot = { _id?: string; id?: string; maxPickups: number; revision?: number };
const normalizeTimeLabel = (value: string) => value.toUpperCase().replace(/\b0(?=\d:)/g, '').replace(/\s+/g, '');

async function openCustomer(browser: Browser): Promise<Page> {
  const customer = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await customer.addInitScript(() => {
    localStorage.setItem('aslikaata_onboarded', 'true');
    localStorage.setItem('aslikaata_location_set', 'true');
    localStorage.setItem('aslikaata_customer_location', JSON.stringify({
      areaName: 'Test Lane', city: 'Vijayawada', state: 'Andhra Pradesh', pincode: '520001',
      latitude: 16.506, longitude: 80.648, formattedAddress: '101 Test Lane, Vijayawada, Andhra Pradesh 520001', source: 'manual',
    }));
  });
  await customer.goto(customerUrl);
  await customer.getByRole('textbox', { name: 'Mobile number' }).fill('9000000101');
  await customer.getByRole('button', { name: 'Continue' }).click();
  await customer.getByRole('button', { name: 'Fill' }).click();
  const request = customer.getByRole('button', { name: 'Schedule Pickup' });
  const personalize = customer.getByRole('heading', { name: "What's your name?" });
  await expect(personalize.or(request)).toBeVisible({ timeout: 20_000 });
  if (await personalize.isVisible().catch(() => false)) {
    await customer.getByRole('textbox', { name: 'Full name' }).fill('E2E Verified Customer');
    await customer.getByRole('button', { name: 'Continue', exact: true }).click();
  }
  await expect(request).toBeVisible();
  await request.click();
  await expect(customer.getByRole('heading', { name: 'Estimated Weight' })).toBeVisible();
  return customer;
}

async function adminRanges(admin: Page): Promise<WeightRange[]> {
  const result = await admin.evaluate(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/admin/catalog/weight-ranges`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('aslikaata_admin_access_token') || ''}` },
      signal: AbortSignal.timeout(30_000),
    });
    return { status: response.status, body: await response.json() };
  }, backendUrl);
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return result.body.data as WeightRange[];
}

async function adminSlots(admin: Page): Promise<TimeSlot[]> {
  const result = await admin.evaluate(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/admin/catalog/slots`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('aslikaata_admin_access_token') || ''}` },
      signal: AbortSignal.timeout(30_000),
    });
    return { status: response.status, body: await response.json() };
  }, backendUrl);
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return result.body.data as TimeSlot[];
}

async function customerPickups(customer: Page): Promise<Pickup[]> {
  const result = await customer.evaluate(async (baseUrl) => {
    const stored = localStorage.getItem('aslikaata_customer_auth_session_tokens');
    const session = stored ? JSON.parse(stored) as { accessToken?: string | null } : {};
    const accessToken = session.accessToken || localStorage.getItem('aslikaata_customer_access_token') || '';
    const response = await fetch(`${baseUrl}/customer/pickups`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(30_000),
    });
    return { status: response.status, body: await response.json() };
  }, backendUrl);
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return result.body.data as Pickup[];
}

async function setTimeSlotCapacity(admin: Page, id: string, maxPickups: number, expectedRevision: number): Promise<void> {
  const result = await admin.evaluate(async ({ baseUrl, slotId, capacity, revision }) => {
    const response = await fetch(`${baseUrl}/admin/catalog/slots/${slotId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${localStorage.getItem('aslikaata_admin_access_token') || ''}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ maxPickups: capacity, expectedRevision: revision }),
      signal: AbortSignal.timeout(30_000),
    });
    return { status: response.status, body: await response.json() };
  }, { baseUrl: backendUrl, slotId: id, capacity: maxPickups, revision: expectedRevision });
  expect(result.status, JSON.stringify(result.body)).toBe(200);
}

async function ensureBookingCoverage(admin: Page): Promise<string> {
  const result = await admin.evaluate(async (baseUrl) => {
    const headers = {
      Authorization: `Bearer ${localStorage.getItem('aslikaata_admin_access_token') || ''}`,
      'Content-Type': 'application/json',
    };
    const response = await fetch(`${baseUrl}/admin/divisions`, {
      headers,
      signal: AbortSignal.timeout(30_000),
    });
    const body = await response.json();
    if (!response.ok) return { status: response.status, body };
    const locations = Array.isArray(body.data) ? body.data : Array.isArray(body) ? body : [];
    const existing = locations.find((location: { isActive?: boolean; pincodes?: string[] }) =>
      location.isActive === true && location.pincodes?.includes('520001'),
    );
    if (existing) return { status: response.status, body: existing };

    const createResponse = await fetch(`${baseUrl}/admin/divisions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'E2E Vijayawada Booking Coverage',
        code: 'E2E_VJA_BOOKING_520001',
        city: 'Vijayawada',
        state: 'Andhra Pradesh',
        country: 'India',
        pincodes: ['520001'],
        isActive: true,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    return { status: createResponse.status, body: await createResponse.json() };
  }, backendUrl);
  expect([200, 201], JSON.stringify(result.body)).toContain(result.status);
  const location = result.body.data ?? result.body;
  expect(location._id || location.id, JSON.stringify(result.body)).toBeTruthy();
  return String(location._id || location.id);
}

async function customerPickupDetails(page: Page, id: string): Promise<Pickup> {
  const response = await page.evaluate(async ({ baseUrl, pickupId }) => {
    const stored = localStorage.getItem('aslikaata_customer_auth_session_tokens');
    const session = stored ? JSON.parse(stored) as { accessToken?: string | null } : {};
    const accessToken = session.accessToken || localStorage.getItem('aslikaata_customer_access_token') || '';
    const result = await fetch(`${baseUrl}/customer/pickups/${pickupId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(30_000),
    });
    return { status: result.status, body: await result.json() };
  }, { baseUrl: backendUrl, pickupId: id });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body.data as Pickup;
}

async function capture(admin: Page, customer: Page, info: TestInfo, name: string) {
  const directory = info.outputPath('screenshots');
  await fs.mkdir(directory, { recursive: true });
  await Promise.all([
    admin.screenshot({ path: path.join(directory, `${name}-admin.png`), fullPage: true }),
    customer.screenshot({ path: path.join(directory, `${name}-customer.png`), fullPage: true }),
  ]);
}

test('@weight-booking creates pickup with new range and preserves its snapshot after Admin edit', async ({ page, browser }, info) => {
  if (info.project.name !== 'desktop-chrome') test.skip();
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(30_000);
  test.setTimeout(120_000);
  await page.goto('/weight-ranges');
  await expect(page.getByRole('heading', { name: 'Estimated Weight Ranges' })).toBeVisible();
  const divisionId = await ensureBookingCoverage(page);
  const customer = await openCustomer(browser);
  const runId = Date.now();
  let rangeId = '';
  try {
    const activeRanges = (await adminRanges(page)).filter((range) => range.isActive);
    let minKg = 37.1;
    while (activeRanges.some((range) => range.minGrams < Math.round((minKg + 0.1) * 1000) && range.maxGrams > Math.round(minKg * 1000))) {
      minKg = Number((minKg + 0.1).toFixed(1));
    }
    const maxKg = Number((minKg + 0.1).toFixed(1));
    const label = `Browser Booking ${runId} ${minKg}-${maxKg} kg`;
    const updatedLabel = `Browser Booking Updated ${runId} ${minKg}-${maxKg} kg`;
    await capture(page, customer, info, '00-before-booking-range');
    await page.getByLabel('Display label').last().fill(label);
    await page.getByLabel('Minimum (kg)').fill(String(minKg));
    await page.getByLabel('Maximum (kg)').fill(String(maxKg));
    await page.getByRole('button', { name: 'Add weight range' }).click();
    await expect(page.getByRole('status')).toContainText('Weight range created.');
    const created = (await adminRanges(page)).find((range) => range.displayLabel === label);
    expect(created?.isActive).toBe(true);
    rangeId = String(created?._id || created?.id || '');
    expect(rangeId).toBeTruthy();
    const rangeRevision = created!.revision;
    const minGrams = Math.round(minKg * 1000);
    const maxGrams = Math.round(maxKg * 1000);
    await expect(customer.locator(`[data-weight-range-id="${rangeId}"]`)).toHaveText(label, { timeout: 30_000 });
    await capture(page, customer, info, '01-after-range-create');

    await customer.getByRole('button', { name: 'Bike Pickup' }).click();
    const scrapSection = customer.locator('section').filter({ has: customer.getByRole('heading', { name: 'Select Scrap Types' }) }).first();
    const paperOption = scrapSection.getByRole('button').filter({ hasText: /Paper/ }).first();
    await paperOption.click();
    await customer.locator(`[data-weight-range-id="${rangeId}"]`).click();
    await expect(customer.locator(`[data-weight-range-id="${rangeId}"]`)).toHaveAttribute('aria-pressed', 'true');
    await expect(customer.getByRole('button', { name: 'Change' })).toBeVisible();

    const dateSection = customer.locator('section').filter({ has: customer.getByRole('heading', { name: 'Date' }) }).first();
    await dateSection.getByRole('button').nth(1).click();
    const timeSection = customer.locator('section').filter({ has: customer.getByRole('heading', { name: 'Time' }) }).first();
    const availableTime = timeSection.locator('[data-time-slot-id]:not([disabled])').first();
    await expect(availableTime).toBeVisible();
    await expect(availableTime).toBeEnabled();
    const bookedTimeLabel = (await availableTime.innerText()).trim();
    await availableTime.click();
    await expect(availableTime).toHaveAttribute('aria-pressed', 'true');
    const cashOption = customer.getByRole('button', { name: 'Cash' });
    await expect(cashOption).toHaveAttribute('aria-pressed', 'true');
    await customer.getByRole('button', { name: 'UPI', exact: true }).click();
    const upiField = customer.getByLabel('Your UPI ID');
    await expect(upiField).toBeVisible();
    await upiField.fill('e2e.verified@upi');
    await expect(customer.getByRole('button', { name: /Confirm Pickup/i })).toBeEnabled();
    await cashOption.click();
    await expect(upiField).toHaveCount(0);
    await customer.getByRole('button', { name: 'Donation' }).click();
    const donationRecipient = customer.getByLabel('Donation recipient');
    await expect(donationRecipient).toBeEnabled();
    await donationRecipient.selectOption('000000000000000000001401');
    await expect(donationRecipient).toHaveValue('000000000000000000001401');
    await expect(customer.getByLabel(/receipt/i)).toHaveCount(0);
    await donationRecipient.scrollIntoViewIfNeeded();
    const donationLayout = await customer.evaluate(() => {
      const select = document.querySelector('select[aria-label="Donation recipient"], label:has(select) select');
      const footer = document.querySelector('footer');
      const selection = select?.getBoundingClientRect();
      const action = footer?.getBoundingClientRect();
      return { selectionBottom: selection?.bottom ?? Infinity, actionTop: action?.top ?? -Infinity };
    });
    expect(donationLayout.selectionBottom).toBeLessThanOrEqual(donationLayout.actionTop);
    await capture(page, customer, info, '02-before-booking-submit');

    const createResponsePromise = customer.waitForResponse((response) =>
      response.request().method() === 'POST' && response.url().includes('/customer/pickups/request'), { timeout: 30_000 },
    );
    await customer.getByRole('button', { name: /Confirm Pickup/i }).click();
    const createResponse = await createResponsePromise;
    expect(createResponse.status(), await createResponse.text()).toBe(201);
    const responseBody = await createResponse.json();
    const createdPickup = responseBody.data as Pickup;
    expect(createdPickup).toHaveProperty('divisionId', divisionId);
    expect(createdPickup._id).toBeTruthy();
    expect(createdPickup.estimatedWeightRangeId).toBe(rangeId);
    expect(createdPickup.settlementPreference).toBe('DONATE');
    expect(createdPickup.donationRecipientId).toBe('000000000000000000001401');
    expect(createdPickup.estimatedWeightSnapshot).toMatchObject({
      displayLabel: label, minGrams, maxGrams, revision: rangeRevision,
    });
    expect(['REQUESTED', 'SCHEDULED']).toContain(createdPickup.status);
    await capture(page, customer, info, '03-booking-created');

    const beforeCustomerEdit = await customerPickupDetails(customer, createdPickup._id);
    expect(beforeCustomerEdit.estimatedWeightSnapshot).toEqual(createdPickup.estimatedWeightSnapshot);
    expect(beforeCustomerEdit.settlementPreference).toBe('DONATE');
    expect(beforeCustomerEdit.donationRecipientId).toBe('000000000000000000001401');

    const upiPayload = createResponse.request().postDataJSON() as Record<string, unknown>;
    upiPayload.settlementPreference = 'UPI';
    upiPayload.upiId = 'e2e.verified@upi';
    delete upiPayload.donationRecipientId;
    const upiBooking = await customer.evaluate(async ({ baseUrl, payload }) => {
      const stored = localStorage.getItem('aslikaata_customer_auth_session_tokens');
      const session = stored ? JSON.parse(stored) as { accessToken?: string | null } : {};
      const accessToken = session.accessToken || localStorage.getItem('aslikaata_customer_access_token') || '';
      const response = await fetch(`${baseUrl}/customer/pickups/request`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30_000),
      });
      return { status: response.status, body: await response.json() };
    }, { baseUrl: backendUrl, payload: upiPayload });
    expect(upiBooking.status, JSON.stringify(upiBooking.body)).toBe(201);
    const upiPickup = upiBooking.body.data as Pickup;
    expect(upiPickup.settlementPreference).toBe('UPI');
    expect(upiPickup.customerUpiId).toBe('e2e.verified@upi');
    expect(upiPickup.donationRecipientId).toBeFalsy();
    const persistedUpiPickup = await customerPickupDetails(customer, upiPickup._id);
    expect(persistedUpiPickup.settlementPreference).toBe('UPI');
    expect(persistedUpiPickup.customerUpiId).toBe('e2e.verified@upi');

    const timeSnapshot = (createdPickup as Pickup & { timeSlotSnapshot: { displayLabel: string } }).timeSlotSnapshot;
    expect(normalizeTimeLabel(timeSnapshot.displayLabel)).toBe(normalizeTimeLabel(bookedTimeLabel));

    const row = page.locator(`tr[data-weight-range-id="${rangeId}"]`);
    await row.getByRole('button', { name: 'Edit' }).click();
    await row.getByLabel('Display label').fill(updatedLabel);
    await row.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('status')).toContainText('Weight range updated.');
    const newCatalogRange = (await adminRanges(page)).find((range) => (range._id || range.id) === rangeId);
    expect(newCatalogRange?.displayLabel).toBe(updatedLabel);
    const afterCustomerEdit = await customerPickupDetails(customer, createdPickup._id);
    expect(afterCustomerEdit.estimatedWeightRangeId).toBe(rangeId);
    expect(afterCustomerEdit.estimatedWeightSnapshot).toEqual(createdPickup.estimatedWeightSnapshot);
    await capture(page, customer, info, '04-after-catalog-edit-snapshot-preserved');

    const bookedSlotId = String(createdPickup.timeSlotId || '');
    expect(bookedSlotId).toBeTruthy();
    const slot = (await adminSlots(page)).find((item) => (item._id || item.id) === bookedSlotId);
    expect(slot).toBeTruthy();
    const matchingBookings = (await customerPickups(customer)).filter((pickup) =>
      pickup.scheduledDate === createdPickup.scheduledDate && pickup.timeSlotId === bookedSlotId &&
      !['CANCELLED', 'FAILED'].includes(pickup.status),
    );
    expect(matchingBookings.length).toBeGreaterThan(0);
    const originalCapacity = slot!.maxPickups;
    const currentRevision = slot!.revision ?? 1;
    const retryPayload = createResponse.request().postDataJSON() as Record<string, unknown>;
    retryPayload.estimatedWeightRangeRevision = newCatalogRange!.revision;
    let capacityChanged = false;
    try {
      await setTimeSlotCapacity(page, bookedSlotId, matchingBookings.length, currentRevision);
      capacityChanged = true;
      const rejected = await customer.evaluate(async ({ baseUrl, payload }) => {
        const stored = localStorage.getItem('aslikaata_customer_auth_session_tokens');
        const session = stored ? JSON.parse(stored) as { accessToken?: string | null } : {};
        const accessToken = session.accessToken || localStorage.getItem('aslikaata_customer_access_token') || '';
        const response = await fetch(`${baseUrl}/customer/pickups/request`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(30_000),
        });
        return { status: response.status, body: await response.json() };
      }, { baseUrl: backendUrl, payload: retryPayload });
      expect(rejected.status, JSON.stringify(rejected.body)).toBe(400);
      expect(JSON.stringify(rejected.body)).toContain('fully booked');
    } finally {
      if (capacityChanged) {
        const latest = (await adminSlots(page)).find((item) => (item._id || item.id) === bookedSlotId);
        expect(latest).toBeTruthy();
        await setTimeSlotCapacity(page, bookedSlotId, originalCapacity, latest!.revision ?? currentRevision + 1);
      }
    }

    await customer.getByRole('button', { name: 'Skip' }).click();
    await customer.locator('button[aria-label="Delete"]').filter({ hasText: 'Cancel Pickup Request' }).click();
    await expect(customer.getByRole('heading', { name: 'Cancel Pickup Request' })).toBeVisible();
    const cancellation = customer.waitForResponse((response) =>
      response.request().method() === 'POST' && response.url().includes(`/customer/pickups/${createdPickup._id}/cancel`), { timeout: 30_000 },
    );
    await customer.getByRole('button', { name: 'Confirm Cancel' }).click();
    const cancellationResponse = await cancellation;
    expect(cancellationResponse.ok(), await cancellationResponse.text()).toBe(true);
    const cancelledPickup = await customerPickupDetails(customer, createdPickup._id);
    expect(cancelledPickup.status).toBe('CANCELLED');
    expect(cancelledPickup.estimatedWeightSnapshot).toEqual(createdPickup.estimatedWeightSnapshot);
    await capture(page, customer, info, '05-cancelled-pickup-snapshot-preserved');
  } finally {
    await customer.close();
  }
});
