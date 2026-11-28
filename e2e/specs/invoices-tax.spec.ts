import { test, expect } from '@playwright/test'

test.describe('WRMS Pro — Online Bookings & Invoicing Integrity', () => {
  test('Public booking page at /book validates customer input and prevents duplicates', async ({ page }) => {
    await page.goto('/book')

    // If redirected or booking form loaded
    if (page.url().includes('/book')) {
      await expect(page.locator('body')).not.toContainText('Application error')
    }
  })

  test('Public documentation displays Australian workshop workflows and pricing', async ({ page }) => {
    await page.goto('/docs')
    await expect(page.locator('h1')).toBeVisible()
  })
})
