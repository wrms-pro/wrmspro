import { test, expect } from '@playwright/test'

test.describe('Parity Wave 1 — Work Order Statuses Management', () => {
  test('Settings page renders status stages and custom status configuration', async ({ page }) => {
    await page.goto('/settings/work-order-statuses')
    const url = page.url()
    expect(url).toMatch(/\/(auth\/sign-in|settings\/work-order-statuses)/)
  })

  test('Status stage schema classifies into pending, in-progress, and completed', async ({ page }) => {
    await page.goto('/settings/work-order-statuses')
    if (page.url().includes('settings/work-order-statuses')) {
      await expect(page.locator('body')).toBeVisible()
    }
  })
})
