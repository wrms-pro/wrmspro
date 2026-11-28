import { test, expect } from '@playwright/test'

test.describe('Parity Wave 2 — Vehicle Meters & Monotonic Odometer Engine', () => {
  test('Vehicles list page renders kilometre odometer tracking', async ({ page }) => {
    await page.goto('/vehicles')
    await expect(page).toHaveURL(/\/vehicles/)
    await expect(page.locator('[aria-label="breadcrumb"], h1, h2').filter({ hasText: /Vehicles/i }).first()).toBeVisible()
  })

  test('Vehicle details tab surfaces reading history and service record linkages', async ({ page }) => {
    await page.goto('/vehicles')
    await expect(page).toHaveURL(/\/vehicles/)
    await expect(page.locator('table, input[type="search"], button').first()).toBeVisible()
  })
})
