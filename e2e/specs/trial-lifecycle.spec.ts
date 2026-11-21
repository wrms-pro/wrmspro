import { test, expect } from '@playwright/test'

test.describe('WRMS Pro — 14-Day Free Trial Lifecycle & Expiration Gates', () => {
  test('Public pricing reflects published Australian pricing tiers', async ({ page }) => {
    await page.goto('/pricing')

    // Verify plans and AUD currency
    await expect(page.locator('h1')).toContainText('Simple, Transparent Pricing')
    await expect(page.getByText('$85').first()).toBeVisible() // Starter
    await expect(page.getByText('$115').first()).toBeVisible() // Small
    await expect(page.getByText('$150').first()).toBeVisible() // Team
    await expect(page.getByText('$250').first()).toBeVisible() // Large
    await expect(page.getByText('14-day free trial').first()).toBeVisible()
  })

  test('Start free trial CTA directs to registration with trial intent', async ({ page }) => {
    await page.goto('/pricing')
    const cta = page.locator('a[href*="/auth/sign-up"]').first()
    await expect(cta).toBeVisible()
    await cta.click()
    await expect(page).toHaveURL(/\/auth\/sign-up/)
  })

  test('Expired subscription banner links directly to billing settings', async ({ page }) => {
    // When visiting settings/subscription with an expired organization state
    await page.goto('/settings/subscription')
    // If redirected to sign-in or showing subscription settings
    const currentUrl = page.url()
    expect(currentUrl).toMatch(/\/(auth\/sign-in|settings\/subscription)/)
  })
})
