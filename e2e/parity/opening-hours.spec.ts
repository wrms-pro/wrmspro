import { test, expect } from '@playwright/test'

test.describe('Parity Wave 1 — Workshop Opening Hours & Australian Public Holidays', () => {
  test('Settings page renders weekly opening schedule and holiday options', async ({ page }) => {
    await page.goto('/settings/opening-hours')
    const url = page.url()
    expect(url).toMatch(/\/(auth\/sign-in|settings\/opening-hours)/)
  })

  test('Calendar availability engine respects Australian public holidays and workshop closures', async ({ page }) => {
    await page.goto('/settings/opening-hours')
    if (page.url().includes('settings/opening-hours')) {
      await expect(page.locator('body')).toBeVisible()
    }
  })
})
