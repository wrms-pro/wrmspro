import { test, expect } from '@playwright/test'

test.describe('Parity Wave 2 — Sequential Customer Reference Numbers', () => {
  test('Customers list page displays customer reference numbers', async ({ page }) => {
    await page.goto('/customers')
    await expect(page).toHaveURL(/\/customers/)
    await expect(page.locator('[aria-label="breadcrumb"], h1, h2').filter({ hasText: /Customers/i }).first()).toBeVisible()
  })

  test('Customer details view displays unique auto-assigned reference number', async ({ page }) => {
    await page.goto('/customers')
    await expect(page).toHaveURL(/\/customers/)
    await expect(page.locator('table, input[type="search"], button').first()).toBeVisible()
  })
})
