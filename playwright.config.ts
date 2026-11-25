import { defineConfig } from '@playwright/test';

const frontendUrl = 'http://127.0.0.1:3001';
const backendUrl = 'http://127.0.0.1:4100/api/v1';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: true,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  outputDir: 'test-results/artifacts',
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }], ['json', { outputFile: 'test-results/results.json' }]],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: frontendUrl,
    channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    storageState: 'test-results/.auth/super-admin.json',
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/, use: { storageState: undefined } },
    { name: 'desktop-chrome', dependencies: ['setup'], testIgnore: /auth\.setup\.ts/, use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile-chrome', dependencies: ['setup'], testIgnore: /auth\.setup\.ts/, use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: [
    { command: 'npm run e2e:start', cwd: '../aslikaata_be', url: `${backendUrl}/health`, timeout: 120_000, reuseExistingServer: false },
    { command: 'npm run dev', cwd: '.', url: frontendUrl, timeout: 120_000, reuseExistingServer: false, env: { ...process.env, NEXT_PUBLIC_API_URL: backendUrl } },
  ],
});
