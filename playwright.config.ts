import { defineConfig } from '@playwright/test';

const frontendUrl = 'http://127.0.0.1:3101';
const customerUrl = 'http://127.0.0.1:3100';
const backendUrl = 'http://127.0.0.1:4100/api/v1';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  outputDir: 'test-results/artifacts',
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }], ['json', { outputFile: 'test-results/results.json' }]],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: frontendUrl,
    channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'off',
    storageState: 'test-results/.auth/super-admin.json',
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/, use: { storageState: { cookies: [], origins: [] } } },
    { name: 'desktop-chrome', dependencies: ['setup'], testIgnore: /auth\.setup\.ts/, use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile-chrome', dependencies: ['setup'], testIgnore: /auth\.setup\.ts/, use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: [
    { command: 'npm run e2e:start', cwd: '../aslikaata_be', url: 'http://127.0.0.1:4100/health', timeout: 180_000, reuseExistingServer: process.env.E2E_REUSE_SERVERS === 'true', env: { ...process.env, E2E_SKIP_BUILD: 'true' } },
    { command: 'node ./node_modules/next/dist/bin/next dev --webpack -p 3101', cwd: '.', url: frontendUrl, timeout: 180_000, reuseExistingServer: process.env.E2E_REUSE_SERVERS === 'true', env: { ...process.env, NEXT_PUBLIC_API_URL: backendUrl, NEXT_PUBLIC_SOCKET_URL: 'http://127.0.0.1:4100', ASLIKAATA_LOCAL_WEB_RUNTIME: '1' } },
    { command: 'node ./node_modules/next/dist/bin/next dev --webpack -p 3100', cwd: '../customerApp_fe', url: customerUrl, timeout: 180_000, reuseExistingServer: process.env.E2E_REUSE_SERVERS === 'true', env: { ...process.env, NEXT_PUBLIC_API_URL: backendUrl, NEXT_PUBLIC_SOCKET_URL: 'http://127.0.0.1:4100', ASLIKAATA_LOCAL_WEB_RUNTIME: '1', ASLIKAATA_LOCAL_DIST_DIR: '.next-e2e' } },
  ],
});
