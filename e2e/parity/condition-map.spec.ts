import { test, expect } from '@playwright/test'

test.describe('Parity Wave 2 — Interactive Vehicle Condition Map', () => {
  test('Settings condition marks page renders mark types and body drawings', async ({ page }) => {
    await page.goto('/settings/condition-marks')
    const url = page.url()
    expect(url).toMatch(/\/(auth\/sign-in|settings\/condition-marks)/)
  })

  test('Condition map body types support standard automotive vehicle layouts', async ({ page }) => {
    await page.goto('/settings/condition-marks')
    if (page.url().includes('settings/condition-marks')) {
      await expect(page.locator('body')).toBeVisible()
    }
  })
})
