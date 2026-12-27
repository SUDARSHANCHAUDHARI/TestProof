import { defineConfig } from '@playwright/test';

const APP_URL = 'http://localhost:4173';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  timeout: 15_000,
  expect: { timeout: 3_000 },
  reporter: [['list'], ['json', { outputFile: 'reports/results.json' }]],
  use: {
    // prove.mjs changes BASE_URL to its own address. The app itself stays on APP_URL.
    baseURL: process.env.BASE_URL ?? APP_URL,
    actionTimeout: 3_000,
    // Optional: use a browser you already have instead of `npx playwright install chromium`.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: { command: 'node app.mjs', url: `${APP_URL}/login`, reuseExistingServer: false },
});
