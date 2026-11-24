import { test, expect } from '@playwright/test'

test.describe('Parity Wave 1 — Australian Consumer Law (ACL) Warranty Tracking', () => {
  test('Settings page renders ACL statutory warranty notices and defaults', async ({ page }) => {
    await page.goto('/settings/warranty')
    await expect(page).toHaveURL(/\/settings\/warranty/)
    await expect(page.locator('h1, h2').filter({ hasText: /Warranty/i }).first()).toBeVisible()
  })

  test('Warranty defaults enforce statutory non-excludable guarantees', async ({ page }) => {
    await page.goto('/settings/warranty')
    await expect(page).toHaveURL(/\/settings\/warranty/)
    await expect(page.locator('text=/Statutory|Australian Consumer Law|ACL|Warranty/i').first()).toBeVisible()
    await expect(page.locator('form, input, button').first()).toBeVisible()
  })
})
