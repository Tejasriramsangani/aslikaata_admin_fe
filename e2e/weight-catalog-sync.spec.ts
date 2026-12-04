import { expect, test, type Browser, type Page } from '@playwright/test';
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
  isOpenEnded?: boolean;
  isActive: boolean;
  isArchived?: boolean;
};

async function openCustomerBooking(browser: Browser): Promise<Page> {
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
  const requestButton = customer.getByRole('button', { name: 'Schedule Pickup' });
  const personalizationHeading = customer.getByRole('heading', { name: "What's your name?" });
  await expect(personalizationHeading.or(requestButton)).toBeVisible({ timeout: 20_000 });
  if (await personalizationHeading.isVisible().catch(() => false)) {
    await customer.getByRole('textbox', { name: 'Full name' }).fill('E2E Verified Customer');
    await customer.getByRole('button', { name: 'Continue', exact: true }).click();
  }
  await expect(requestButton).toBeVisible({ timeout: 20_000 });
  await requestButton.click();
  await expect(customer.getByRole('heading', { name: 'Estimated Weight' })).toBeVisible({ timeout: 15_000 });
  return customer;
}

async function addRange(admin: Page, label: string, minKg: number, maxKg: number): Promise<void> {
  await admin.getByLabel('Display label').last().fill(label);
  await admin.getByLabel('Minimum (kg)').fill(String(minKg));
  await admin.getByLabel('Maximum (kg)').fill(String(maxKg));
  await admin.getByRole('button', { name: 'Add weight range' }).click();
  await expect(admin.getByRole('status')).toContainText('Weight range created.');
  await expect(admin.getByRole('row').filter({ hasText: label })).toBeVisible();
}

async function capturePair(admin: Page, customer: Page, name: string): Promise<void> {
  const directory = path.join(process.cwd(), 'test-results', 'weight-catalog-sync');
  await fs.mkdir(directory, { recursive: true });
  await customer.getByRole('heading', { name: 'Estimated Weight' }).scrollIntoViewIfNeeded();
  await Promise.all([
    admin.screenshot({ path: path.join(directory, `${name}-admin.png`), fullPage: true }),
    customer.screenshot({ path: path.join(directory, `${name}-customer.png`), fullPage: true }),
  ]);
}

async function assertCatalogsMatch(admin: Page, customer: Page): Promise<void> {
  const [adminResponse, customerResponse, chips] = await Promise.all([
    admin.evaluate(async (baseUrl) => (await fetch(`${baseUrl}/admin/catalog/weight-ranges`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('aslikaata_admin_access_token') || ''}` },
      signal: AbortSignal.timeout(30_000),
    })).json(), backendUrl),
    customer.evaluate(async (baseUrl) => (await fetch(`${baseUrl}/catalog/weight-ranges`, { signal: AbortSignal.timeout(30_000) })).json(), backendUrl),
    customer.locator('[data-weight-range-id]').evaluateAll((nodes) => nodes.map((node) => ({
      id: node.getAttribute('data-weight-range-id'),
      label: node.textContent?.trim(),
    }))),
  ]);
  const adminData = adminResponse.data;
  expect(Array.isArray(adminData), JSON.stringify(adminResponse)).toBe(true);
  const activeAdmin = (adminData as CatalogRange[]).filter((range) => range.isActive && !range.isArchived).sort((a, b) =>
    a.minGrams - b.minGrams || a.maxGrams - b.maxGrams || String(a._id || a.id).localeCompare(String(b._id || b.id)),
  );
  const customerRanges = customerResponse.data.ranges as CatalogRange[];
  expect(customerRanges.map((range) => range._id || range.id)).toEqual(activeAdmin.map((range) => range._id || range.id));
  expect(customerRanges.map((range) => range.displayLabel)).toEqual(activeAdmin.map((range) => range.displayLabel));
  expect(customerRanges.map((range) => [range.minGrams, range.maxGrams, !!range.isOpenEnded])).toEqual(
    activeAdmin.map((range) => [range.minGrams, range.maxGrams, !!range.isOpenEnded || range.maxGrams === Number.MAX_SAFE_INTEGER]),
  );
  expect(chips.map((chip) => chip.id)).toEqual(customerRanges.map((range) => range._id || range.id));
  expect(chips.map((chip) => chip.label)).toEqual(customerRanges.map((range) => range.displayLabel));
}

async function editRangeLabel(admin: Page, currentLabel: string, nextLabel: string): Promise<void> {
  const match = admin.locator('tr[data-weight-range-id]').filter({ hasText: currentLabel });
  await expect(match).toBeVisible();
  const id = await match.getAttribute('data-weight-range-id');
  expect(id).toBeTruthy();
  const row = admin.locator(`tr[data-weight-range-id="${id}"]`);
  await row.getByRole('button', { name: 'Edit' }).click();
  await row.getByLabel('Display label').fill(nextLabel);
  await row.getByRole('button', { name: 'Save' }).click();
  await expect(admin.getByRole('status')).toContainText('Weight range updated.');
  await expect(admin.getByRole('row').filter({ hasText: nextLabel })).toBeVisible();
}

test('@mutation @weight-catalog synchronizes dynamic customer ranges with Admin changes', async ({ page, browser }) => {
  if (test.info().project.name !== 'desktop-chrome') test.skip();
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(30_000);
  test.setTimeout(120_000);
  const customer = await openCustomerBooking(browser);
  await page.goto('/weight-ranges');
  await expect(page.getByRole('heading', { name: 'Estimated Weight Ranges' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: '5 - 20 kg' })).toBeVisible();
  await expect(customer.locator('[data-weight-range-id]')).toHaveCount(1);
  await capturePair(page, customer, '00-before-dynamic-ranges');

  let created = 0;
  for (const targetCount of [3, 6, 7, 10]) {
    while (created + 1 < targetCount) {
      const index = created++;
      const label = `Browser Dynamic ${20 + index}-${21 + index} kg`;
      await addRange(page, label, 20 + index, 21 + index);
      await expect(customer.getByRole('button', { name: label, exact: true })).toBeVisible({ timeout: 10_000 });
    }
    await expect(customer.locator('[data-weight-range-id]')).toHaveCount(targetCount);
    await assertCatalogsMatch(page, customer);
  }
  await capturePair(page, customer, '01-ten-active-ranges');

  const rangeLabel = 'Browser Lifecycle 30-31 kg';
  await capturePair(page, customer, '02-before-create');
  await addRange(page, rangeLabel, 30, 31);
  await expect(customer.getByRole('button', { name: rangeLabel, exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(customer.locator('[data-weight-range-id]')).toHaveCount(11);
  await assertCatalogsMatch(page, customer);
  await capturePair(page, customer, '03-after-create');

  const renamedLabel = 'Browser Lifecycle Renamed';
  await capturePair(page, customer, '04-before-label-edit');
  await editRangeLabel(page, rangeLabel, renamedLabel);
  await expect(customer.getByRole('button', { name: renamedLabel, exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(customer.getByRole('button', { name: rangeLabel, exact: true })).toHaveCount(0);
  await assertCatalogsMatch(page, customer);
  await capturePair(page, customer, '05-after-label-edit');

  const lifecycleRow = page.locator('tr[data-weight-range-id]').filter({ hasText: renamedLabel });
  const lifecycleId = await lifecycleRow.getAttribute('data-weight-range-id');
  expect(lifecycleId).toBeTruthy();
  const stableLifecycleRow = page.locator(`tr[data-weight-range-id="${lifecycleId}"]`);
  await capturePair(page, customer, '06-before-boundary-edit');
  await stableLifecycleRow.getByRole('button', { name: 'Edit' }).click();
  await stableLifecycleRow.getByLabel('Minimum weight in kilograms').fill('35');
  await stableLifecycleRow.getByLabel('Maximum weight in kilograms').fill('36');
  await stableLifecycleRow.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status')).toContainText('Weight range updated.');
  await expect(customer.locator('[data-weight-range-id]').last()).toContainText(renamedLabel, { timeout: 10_000 });
  await assertCatalogsMatch(page, customer);
  await capturePair(page, customer, '07-after-boundary-edit');

  const movedRow = page.getByRole('row').filter({ hasText: renamedLabel });
  await capturePair(page, customer, '08-before-deactivate');
  await movedRow.getByRole('button', { name: 'Deactivate' }).click();
  await expect(page.getByRole('status')).toContainText('Weight range deactivated.');
  await expect(customer.getByRole('button', { name: renamedLabel, exact: true })).toHaveCount(0, { timeout: 10_000 });
  await assertCatalogsMatch(page, customer);
  await capturePair(page, customer, '09-after-deactivate');

  const inactiveRow = page.getByRole('row').filter({ hasText: renamedLabel });
  await capturePair(page, customer, '10-before-reactivate');
  await inactiveRow.getByRole('button', { name: 'Activate' }).click();
  await expect(page.getByRole('status')).toContainText('Weight range activated.');
  await expect(customer.getByRole('button', { name: renamedLabel, exact: true })).toBeVisible({ timeout: 10_000 });
  await assertCatalogsMatch(page, customer);
  await capturePair(page, customer, '11-after-reactivate');

  const activeRow = page.getByRole('row').filter({ hasText: renamedLabel });
  await capturePair(page, customer, '12-before-archive');
  page.once('dialog', (dialog) => dialog.accept());
  await activeRow.getByRole('button', { name: 'Archive' }).click();
  await expect(page.getByRole('status')).toContainText('Weight range archived.');
  await expect(customer.getByRole('button', { name: renamedLabel, exact: true })).toHaveCount(0, { timeout: 10_000 });
  await assertCatalogsMatch(page, customer);
  await capturePair(page, customer, '13-after-archive');

  const archivedRow = page.getByRole('row').filter({ hasText: renamedLabel });
  await capturePair(page, customer, '14-before-delete');
  page.once('dialog', (dialog) => dialog.accept());
  await archivedRow.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('status')).toContainText('permanently deleted', { timeout: 10_000 });
  await expect(page.getByRole('row').filter({ hasText: renamedLabel })).toHaveCount(0);
  await assertCatalogsMatch(page, customer);
  await capturePair(page, customer, '15-after-delete');

  await capturePair(page, customer, '16-before-overlap-rejection');
  await addRange(page, 'Browser Overlap Rejected', 10, 15).catch(() => undefined);
  await expect(page.locator('main p[role="alert"]')).toContainText(/overlap|conflict/i);
  await expect(customer.getByRole('button', { name: 'Browser Overlap Rejected', exact: true })).toHaveCount(0);
  await capturePair(page, customer, '17-after-overlap-rejection');

  const selectedLabel = 'Browser Dynamic 20-21 kg';
  const selectedChip = customer.getByRole('button', { name: selectedLabel, exact: true });
  await selectedChip.click();
  await expect(selectedChip).toHaveAttribute('aria-pressed', 'true');
  const addressBefore = await customer.locator('section').filter({ has: customer.getByRole('heading', { name: 'Address' }) }).innerText();
  const paperChip = customer.getByRole('button', { name: /Paper \/ Cardboard \/ Plastic/i }).first();
  if (await paperChip.count()) await paperChip.click();
  const paperWasSelected = await paperChip.count() ? await paperChip.getAttribute('aria-pressed') : null;
  const selectedRow = page.getByRole('row').filter({ hasText: selectedLabel });
  await capturePair(page, customer, '18-before-selected-range-deactivate');
  await selectedRow.getByRole('button', { name: 'Deactivate' }).click();
  await expect(page.getByRole('status')).toContainText('Weight range deactivated.');
  await expect(customer.getByText(/available estimated weight ranges changed/i)).toBeVisible({ timeout: 10_000 });
  await expect(customer.locator('[data-weight-range-id][aria-pressed="true"]')).toHaveCount(0);
  expect(await customer.locator('section').filter({ has: customer.getByRole('heading', { name: 'Address' }) }).innerText()).toBe(addressBefore);
  if (paperWasSelected !== null) await expect(paperChip).toHaveAttribute('aria-pressed', paperWasSelected);
  await assertCatalogsMatch(page, customer);
  await capturePair(page, customer, '19-after-selected-range-deactivate');

  const offlineLabel = 'Browser Dynamic 21-22 kg';
  const offlineRow = page.getByRole('row').filter({ hasText: offlineLabel });
  await customer.context().setOffline(true);
  await expect.poll(() => customer.evaluate(() => navigator.onLine)).toBe(false);
  const offlineUpdatedLabel = 'Browser Dynamic Offline Reconciled';
  await capturePair(page, customer, '20-before-offline-admin-edit');
  await editRangeLabel(page, offlineLabel, offlineUpdatedLabel);
  await expect(customer.getByRole('button', { name: offlineUpdatedLabel, exact: true })).toHaveCount(0);
  await customer.context().setOffline(false);
  await expect.poll(() => customer.evaluate(() => navigator.onLine)).toBe(true);
  await expect(customer.getByRole('button', { name: offlineUpdatedLabel, exact: true })).toBeVisible({ timeout: 20_000 });
  await assertCatalogsMatch(page, customer);
  await capturePair(page, customer, '21-after-online-reconciliation');

  await customer.close();
});
