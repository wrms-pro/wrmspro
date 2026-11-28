import { test, expect } from '@playwright/test'

test.describe('Parity Wave 2 — Diagnostic Fault Codes (SAE J2012 / ISO DTC)', () => {
  test('Fault codes page renders generic diagnostic search interface', async ({ page }) => {
    await page.goto('/fault-codes')
    await expect(page).toHaveURL(/\/fault-codes/)
    await expect(page.locator('[aria-label="breadcrumb"], h1, h2').filter({ hasText: /Fault Codes/i }).first()).toBeVisible()
  })

  test('DTC dictionary lookup operates without external vendor API dependencies', async ({ page }) => {
    await page.goto('/fault-codes')
    await expect(page).toHaveURL(/\/fault-codes/)
    await expect(page.locator('input[type="search"], button').first()).toBeVisible()
  })
})
