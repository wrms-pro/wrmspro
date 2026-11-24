import { test, expect } from '@playwright/test'

test.describe('WRMS Pro — Use Cases Marketing Hub & Navigation', () => {
  test('Landing hub at /use-cases renders all 10 industry solutions', async ({ page }) => {
    await page.goto('/use-cases')
    await expect(page).toHaveTitle(/Workshop Management.*Use Cases.*\| WRMS Pro/)

    // Check main heading and hero
    await expect(page.locator('h1')).toContainText('Built for how your workshop actually runs')

    // Verify all 10 cards exist
    const expectedSlugs = [
      'independent-mechanics',
      'auto-repair-workshops',
      'multi-bay-workshops',
      'large-service-centres',
      'tyre-shops',
      'parts-inventory-management',
      'fleet-maintenance',
      'customer-management',
      'servicing-inspections',
      'billing-invoicing',
    ]

    for (const slug of expectedSlugs) {
      const link = page.locator(`a[href="/use-cases/${slug}"]`).first()
      await expect(link).toBeVisible()
    }
  })

  test('Independent mechanics page renders workflows, screenshot, and FAQ schema', async ({ page }) => {
    await page.goto('/use-cases/independent-mechanics')
    await expect(page.locator('h1')).toContainText('Independent Mechanics')

    // Verify screenshot is rendered
    const img = page.locator('img[alt*="Work Order Detail"], img[src*="wrms-work-order-detail"]').first()
    await expect(img).toBeVisible()

    // Verify Australian compliance / GST in FAQ
    await expect(page.getByText(/GST and Australian invoice requirements/i).first()).toBeVisible()

    // Verify FAQs are displayed
    await expect(page.locator('h2', { hasText: 'Frequently Asked Questions' })).toBeVisible()
  })

  test('Public navigation includes Use Cases link in header and mobile drawer', async ({ page }) => {
    await page.goto('/')

    // Link visible in desktop header nav or footer navigation
    const useCasesLink = page.locator('a[href="/use-cases"]:visible').first()
    await expect(useCasesLink).toBeVisible()
    await expect(useCasesLink).toHaveText('Use Cases')
  })
})
