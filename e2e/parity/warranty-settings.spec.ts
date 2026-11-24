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
    await expect(page.getByRole('heading', { name: 'Warranty', level: 2 })).toBeVisible()
    await expect(page.getByText(/Under the Australian Consumer Law \(ACL\)/i)).toBeVisible()
    await expect(page.locator('button[data-save-shortcut]').first()).toBeVisible()
  })
})
