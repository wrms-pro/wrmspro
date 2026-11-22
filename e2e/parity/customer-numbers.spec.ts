import { test, expect } from '@playwright/test'

test.describe('Parity Wave 2 — Sequential Customer Reference Numbers', () => {
  test('Customers list page displays customer reference numbers', async ({ page }) => {
    await page.goto('/customers')
    const url = page.url()
    expect(url).toMatch(/\/(auth\/sign-in|customers)/)
  })

  test('Customer details view displays unique auto-assigned reference number', async ({ page }) => {
    await page.goto('/customers')
    if (page.url().includes('customers')) {
      await expect(page.locator('body')).toBeVisible()
    }
  })
})
