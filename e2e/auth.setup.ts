import { test as setup, expect } from '@playwright/test';

setup('authenticate isolated Super Admin fixture', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('you@company.com').fill('superadmin.e2e@aslikaata.test');
  await page.locator('input[type="password"]').fill('E2ePass!234');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.context().storageState({ path: 'test-results/.auth/super-admin.json' });
});
