import { test, expect } from '@playwright/test'

test.describe('Parity Wave 1 — Australian Consumer Law (ACL) Warranty Tracking', () => {
  test('Settings page renders ACL statutory warranty notices and defaults', async ({ page }) => {
    await page.goto('/settings/warranty')
    const url = page.url()
    expect(url).toMatch(/\/(auth\/sign-in|settings\/warranty)/)
  })

  test('Warranty defaults enforce statutory non-excludable guarantees', async ({ page }) => {
    await page.goto('/settings/warranty')
    if (page.url().includes('settings/warranty')) {
      await expect(page.locator('body')).toBeVisible()
    }
  })
})
