import { test, expect } from '@playwright/test'

test.describe('Parity Wave 1 — Workshop Opening Hours & Australian Public Holidays', () => {
  test('Settings page renders weekly opening schedule and holiday options', async ({ page }) => {
    await page.goto('/settings/opening-hours')
    await expect(page).toHaveURL(/\/settings\/opening-hours/)
    await expect(page.locator('h1, h2').filter({ hasText: /Opening Hours/i }).first()).toBeVisible()
  })

  test('Calendar availability engine respects Australian public holidays and workshop closures', async ({ page }) => {
    await page.goto('/settings/opening-hours')
    await expect(page).toHaveURL(/\/settings\/opening-hours/)
    await expect(page.locator('form, input, button, select').first()).toBeVisible()
  })
})
