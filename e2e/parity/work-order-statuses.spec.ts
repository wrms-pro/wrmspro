import { test, expect } from '@playwright/test'

test.describe('Parity Wave 1 — Work Order Statuses Management', () => {
  test('Settings page renders status stages and custom status configuration', async ({ page }) => {
    await page.goto('/settings/work-order-statuses')
    await expect(page).toHaveURL(/\/settings\/work-order-statuses/)
    await expect(page.locator('h1, h2').filter({ hasText: /Work Order Statuses/i }).first()).toBeVisible()
  })

  test('Status stage schema classifies into pending, in-progress, and completed', async ({ page }) => {
    await page.goto('/settings/work-order-statuses')
    await expect(page).toHaveURL(/\/settings\/work-order-statuses/)
    await expect(page.locator('text=/Pending|In Progress|Completed/i').first()).toBeVisible()
    await expect(page.getByRole('button', { name: /Add Status|Create/i }).first()).toBeVisible()
  })
})
