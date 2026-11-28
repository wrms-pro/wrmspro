import { defineConfig, devices } from '@playwright/test'

/**
 * WRMS Pro — Playwright End-to-End Test Suite
 *
 * Validates critical real-world workshop workflows:
 * - 14-day free trial lifecycle and mutation guards
 * - Customer portal quote approvals and document access
 * - Online bookings and tenant scoping
 * - Invoicing, 10% Australian GST, and PDF generation
 * - Public Use Cases marketing hub and SEO metadata
 *
 * Configured for Australian locale and workshop timezone (Australia/Sydney).
 */

const baseURL =
  process.env.PLAYWRIGHT_TEST_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    baseURL,
    locale: 'en-AU',
    timezoneId: 'Australia/Sydney',
    storageState: 'e2e/.auth/user.json',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile-chrome',
      use: { ...devices['Pixel 7'] },
    },
  ],
})
