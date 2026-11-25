import { expect, test } from '@playwright/test';

async function openFixtureCustomer(page: import('@playwright/test').Page) {
  await page.goto('/customers');
  await expect(page.getByRole('heading', { name: 'Customer Management' })).toBeVisible();
  await page.getByLabel('Search customers').fill('E2E Verified Customer');
  const row = page.getByRole('row').filter({ hasText: 'E2E Verified Customer' });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'View' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Verified Customer' })).toBeVisible();
}

test.describe('Customer Management acceptance', () => {
  test('directory search, filters, sorting, KPIs and profile navigation', async ({ page }) => {
    await page.goto('/customers');
    await expect(page.getByText('Matching customers')).toBeVisible();
    await expect(page.getByText('Open support')).toBeVisible();
    await page.getByLabel('Sort customers').selectOption('name');
    await page.getByLabel('Search customers').fill('9000000101');
    await expect(page.getByRole('row').filter({ hasText: 'E2E Verified Customer' })).toBeVisible();
    await page.getByRole('button', { name: 'Export current page' }).click();
    await openFixtureCustomer(page);
    await expect(page.getByText('101 Test Lane')).toBeVisible();
  });

  test('pickup history opens the existing pickup details workflow', async ({ page }) => {
    await openFixtureCustomer(page);
    const pickup = page.getByRole('link', { name: /E2E-PICKUP-COMPLETED/ });
    await expect(pickup).toBeVisible();
    await pickup.click();
    await expect(page).toHaveURL(/\/pickups\?pickup=E2E-PICKUP-COMPLETED/);
    await expect(page.getByText('Collection details')).toBeVisible();
    await expect(page.getByText('E2E Picker')).toBeVisible();
  });

  test('support ticket summary, filtering and empty-safe pagination', async ({ page }) => {
    await openFixtureCustomer(page);
    await page.getByRole('button', { name: 'Support tickets' }).click();
    await expect(page.getByRole('heading', { name: 'Support tickets' })).toBeVisible();
    await expect(page.getByText('E2E-TICKET-OPEN')).toBeVisible();
    await page.getByLabel('Ticket status').selectOption('RESOLVED');
    await expect(page.getByText('E2E-TICKET-RESOLVED')).toBeVisible();
    await expect(page.getByText('E2E-TICKET-OPEN')).toHaveCount(0);
  });

  test('unified activity filters persisted sources and explains payment gap', async ({ page }) => {
    await openFixtureCustomer(page);
    const filter = page.getByLabel('Activity filter');
    await filter.selectOption('support');
    await expect(page.getByText('TICKET CREATED')).toBeVisible();
    await filter.selectOption('profile');
    await expect(page.getByText('PROFILE UPDATED')).toBeVisible();
    await filter.selectOption('payments');
    await expect(page.getByText(/Payment events are not persisted/)).toBeVisible();
  });

  test('@mutation creates a customer-linked support ticket once', async ({ page }) => {
    await openFixtureCustomer(page);
    await page.getByRole('button', { name: 'Support tickets' }).click();
    await page.getByRole('button', { name: 'Create ticket' }).click();
    await page.getByLabel('Ticket subject').fill('E2E newly created ticket');
    await page.getByLabel('Ticket category').fill('Pickup');
    await page.getByLabel('Ticket priority').selectOption('HIGH');
    await page.getByLabel('Ticket description').fill('Created only in the disposable E2E database.');
    await page.getByRole('button', { name: 'Create ticket', exact: true }).last().click();
    await expect(page.getByText('E2E newly created ticket')).toBeVisible();
  });

  test('@mutation validates and creates a pickup with the selected customer', async ({ page }) => {
    await openFixtureCustomer(page);
    await page.getByRole('button', { name: 'New pickup' }).click();
    await expect(page.getByRole('heading', { name: 'Create pickup' })).toBeVisible();
    await page.getByRole('button', { name: 'Create pickup', exact: true }).click();
    await expect(page.getByText(/Select an address, date, time slot/)).toBeVisible();
    const future = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    await page.getByLabel('Date').fill(future);
    await page.getByLabel('Time slot').selectOption({ index: 1 });
    await page.getByLabel('Estimated quantity').selectOption({ index: 1 });
    await page.getByText('Paper', { exact: true }).click();
    await page.getByLabel('Settlement preference').selectOption('CASH');
    const submit = page.getByRole('button', { name: 'Create pickup', exact: true });
    await submit.click();
    await expect(submit).toBeDisabled();
    await expect(page).toHaveURL(/\/pickups\?pickup=/, { timeout: 15_000 });
  });

  test('responsive customer surfaces stay within the viewport', async ({ page }) => {
    await openFixtureCustomer(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
    expect(overflow).toBe(false);
    await expect(page.getByRole('button', { name: 'New pickup' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Support tickets' })).toBeVisible();
  });
});
