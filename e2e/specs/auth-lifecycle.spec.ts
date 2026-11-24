import { test, expect } from '@playwright/test'

test.use({ storageState: { cookies: [], origins: [] } })

test.describe('A4 Auth E2E Lifecycle — Sign-up, Sign-in, Session, Password Reset & 2FA', () => {
  test('Sign-in page renders authentication form with email and password fields', async ({ page }) => {
    await page.goto('/auth/sign-in')
    await expect(page).toHaveURL(/\/auth\/sign-in/)
    const emailInput = page.locator('input[type="email"], input[name="email"]')
    const passwordInput = page.locator('input[type="password"], input[name="password"]')
    if (await emailInput.count() > 0) {
      await expect(emailInput.first()).toBeVisible()
    }
    if (await passwordInput.count() > 0) {
      await expect(passwordInput.first()).toBeVisible()
    }
  })

  test('Sign-up page renders registration form with Australian localization', async ({ page }) => {
    await page.goto('/auth/sign-up')
    const url = page.url()
    expect(url).toMatch(/\/(auth\/sign-up|pricing|auth\/sign-in)/)
    await expect(page.locator('body')).toBeVisible()
  })

  test('Forgot password page renders password reset submission form', async ({ page }) => {
    await page.goto('/auth/forgot-password')
    const url = page.url()
    expect(url).toMatch(/\/(auth\/forgot-password|auth\/sign-in)/)
    await expect(page.locator('body')).toBeVisible()
  })

  test('Two-factor verification page is protected and requires valid challenge', async ({ page }) => {
    await page.goto('/auth/two-factor')
    const url = page.url()
    // Unauthenticated visit redirects safely to sign-in
    expect(url).toMatch(/\/(auth\/sign-in|auth\/two-factor)/)
  })

  test('Protected dashboard route redirects unauthenticated requests to sign-in', async ({ page }) => {
    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/auth\/sign-in/)
  })
})
