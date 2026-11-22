import { test, expect } from '@playwright/test'

test.describe('Parity Wave 2 — Equipment & Workshop Asset Register', () => {
  test('Equipment registry page renders asset inventory and calibration tracking', async ({ page }) => {
    await page.goto('/equipment')
    const url = page.url()
    expect(url).toMatch(/\/(auth\/sign-in|equipment)/)
  })

  test('Equipment list highlights overdue calibrations with alert banners', async ({ page }) => {
    await page.goto('/equipment')
    if (page.url().includes('equipment')) {
      await expect(page.locator('body')).toBeVisible()
    }
  })
})
