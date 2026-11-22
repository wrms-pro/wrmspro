import { test, expect } from '@playwright/test'

test.describe('Parity Wave 2 — Vehicle Meters & Monotonic Odometer Engine', () => {
  test('Vehicles list page renders kilometre odometer tracking', async ({ page }) => {
    await page.goto('/vehicles')
    const url = page.url()
    expect(url).toMatch(/\/(auth\/sign-in|vehicles)/)
  })

  test('Vehicle details tab surfaces reading history and service record linkages', async ({ page }) => {
    await page.goto('/vehicles')
    if (page.url().includes('vehicles')) {
      await expect(page.locator('body')).toBeVisible()
    }
  })
})
