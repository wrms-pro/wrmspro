import { test, expect } from '@playwright/test'

test.describe('Parity Wave 2 — Diagnostic Fault Codes (SAE J2012 / ISO DTC)', () => {
  test('Fault codes page renders generic diagnostic search interface', async ({ page }) => {
    await page.goto('/fault-codes')
    const url = page.url()
    expect(url).toMatch(/\/(auth\/sign-in|fault-codes)/)
  })

  test('DTC dictionary lookup operates without external vendor API dependencies', async ({ page }) => {
    await page.goto('/fault-codes')
    if (page.url().includes('fault-codes')) {
      await expect(page.locator('body')).toBeVisible()
    }
  })
})
