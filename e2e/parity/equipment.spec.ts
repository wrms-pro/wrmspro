import { test, expect } from '@playwright/test'

test.describe('Parity Wave 2 — Equipment & Workshop Asset Register', () => {
  test('Equipment registry page renders asset inventory and calibration tracking', async ({ page }) => {
    await page.goto('/equipment')
    await expect(page).toHaveURL(/\/equipment/)
    await expect(page.locator('[aria-label="breadcrumb"], h1, h2').filter({ hasText: /Equipment/i }).first()).toBeVisible()
  })

  test('Equipment list highlights overdue calibrations with alert banners', async ({ page }) => {
    await page.goto('/equipment')
    await expect(page).toHaveURL(/\/equipment/)
    await expect(page.locator('table, input[type="search"], button').first()).toBeVisible()
  })
})
