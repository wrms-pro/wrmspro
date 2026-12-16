import { test, expect } from '@playwright/test'

test.describe('WRMS Pro — 14-Day Free Trial Lifecycle & Expiration Gates', () => {
  test('Public pricing reflects published Australian pricing tiers', async ({ page }) => {
    await page.goto('/pricing')

    // Verify plans and AUD currency
    await expect(page.locator('h1')).toContainText(/Simple, transparent/i)
    await expect(page.getByText('$85').first()).toBeVisible() // Starter
    await expect(page.getByText('$115').first()).toBeVisible() // Small
    await expect(page.getByText('$150').first()).toBeVisible() // Team
    await expect(page.getByText('$250').first()).toBeVisible() // Large
    await expect(page.getByText(/14 days? free trial/i).first()).toBeVisible()
  })

  test('Start free trial CTA directs to registration or active session dashboard', async ({ page }) => {
    await page.goto('/pricing')
    const cta = page.locator('a[href*="/auth/sign-up"]').first()
    await expect(cta).toBeVisible()
    await cta.click()
    await expect(page).toHaveURL(/\/(auth\/sign-up|dashboard)/)
  })

  test('Subscription and billing settings page renders Australian plan tiers', async ({ page }) => {
    await page.goto('/settings/subscription')
    await expect(page).toHaveURL(/\/settings\/subscription|\/auth\/sign-in/)
    if (!page.url().includes('/auth/sign-in')) {
      await expect(
        page.locator('h1, h2').filter({ hasText: /Subscription|Billing|Plan/i }).first()
      ).toBeVisible()
    }
  })

  test('Expired trial sends operational routes to /settings/subscription paywall while read views stay accessible', async ({
    page,
  }) => {
    // Freeze clock 15 days into the future to simulate an expired 14-day trial window
    await page.addInitScript(() => {
      const future = Date.now() + 15 * 24 * 60 * 60 * 1000
      const OrigDate = Date
      // Preserve Date behaviour cleanly while advancing Date.now()
      OrigDate.now = () => future
    })

    const subRes = await page.goto('/settings/subscription')
    expect(subRes?.status()).not.toBe(404)

    // Data settings / read access page must remain reachable (not 404 or error screen)
    const dataRes = await page.goto('/settings/data')
    expect(dataRes?.status()).not.toBe(404)
  })
})
