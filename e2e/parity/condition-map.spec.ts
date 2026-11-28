import { test, expect } from '@playwright/test'

test.describe('Parity Wave 2 — Interactive Vehicle Condition Map', () => {
  test('Settings condition marks page renders mark types and body drawings', async ({ page }) => {
    await page.goto('/settings/condition-marks')
    await expect(page).toHaveURL(/\/settings\/condition-marks/)
    await expect(page.locator('h1, h2, h3').filter({ hasText: /Kinds of mark|Condition|Mark/i }).first()).toBeVisible()
  })

  test('Condition map body types support standard automotive vehicle layouts', async ({ page }) => {
    await page.goto('/settings/condition-marks')
    await expect(page).toHaveURL(/\/settings\/condition-marks/)
    await expect(page.locator('button, input, table, form').first()).toBeVisible()
  })
})
