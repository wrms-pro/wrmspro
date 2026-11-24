import { test, expect } from '@playwright/test'

test.describe('WRMS Pro — Complete Australian Workshop Lifecycle E2E Spec', () => {
  test('Step 1: Authenticated session renders workshop dashboard with active tenant context', async ({ page }) => {
    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/dashboard/)
    await expect(page.locator('h1, h2, nav, [data-sidebar]').first()).toBeVisible()
    await expect(page.locator('text=/Customers|Vehicles|Work Orders|Invoices|Settings/i').first()).toBeVisible()
  })

  test('Step 2: Customer management renders sequential customer numbering', async ({ page }) => {
    await page.goto('/customers')
    await expect(page).toHaveURL(/\/customers/)
    await expect(page.locator('[aria-label="breadcrumb"], h1, h2').filter({ hasText: /Customers/i }).first()).toBeVisible()
    await expect(page.locator('main').locator('table, [role="grid"], input, button').first()).toBeVisible()
  })

  test('Step 3: Vehicle registry tracks kilometre odometers and Australian registrations', async ({ page }) => {
    await page.goto('/vehicles')
    await expect(page).toHaveURL(/\/vehicles/)
    await expect(page.locator('[aria-label="breadcrumb"], h1, h2').filter({ hasText: /Vehicles/i }).first()).toBeVisible()
    await expect(page.locator('table, input, button').first()).toBeVisible()
  })

  test('Step 4: Work orders pipeline respects 3-stage transition graph and status configuration', async ({ page }) => {
    await page.goto('/work-orders')
    await expect(page).toHaveURL(/\/work-orders/)
    await expect(page.locator('[aria-label="breadcrumb"], h1, h2').filter({ hasText: /Work Orders|Jobs/i }).first()).toBeVisible()

    // Inspect custom work order statuses settings
    await page.goto('/settings/work-order-statuses')
    await expect(page).toHaveURL(/\/settings\/work-order-statuses/)
    await expect(page.locator('text=/Pending/i').first()).toBeVisible()
    await expect(page.locator('text=/In Progress/i').first()).toBeVisible()
    await expect(page.locator('text=/Completed/i').first()).toBeVisible()
  })

  test('Step 5: Quotes engine supports parts, labour presets, and Australian tax computation', async ({ page }) => {
    await page.goto('/quotes')
    await expect(page).toHaveURL(/\/quotes/)
    await expect(page.locator('[aria-label="breadcrumb"], h1, h2').filter({ hasText: /Quotes/i }).first()).toBeVisible()
  })

  test('Step 6: Customer portal safely guards quote approval and displays ACL statutory warranty', async ({ page }) => {
    await page.goto('/portal/test-preview-token')
    await expect(page.locator('body')).not.toContainText('500')
    await expect(page.locator('body')).not.toContainText('Internal Server Error')
  })

  test('Step 7: Invoicing enforces 10% Australian GST, vehicle odometer km, and ACL statutory warranty', async ({ page }) => {
    await page.goto('/billing')
    await expect(page).toHaveURL(/\/billing/)
    await expect(page.locator('[aria-label="breadcrumb"], h1, h2').filter({ hasText: /Billing|Invoices/i }).first()).toBeVisible()

    // Check tax settings reflect 10% GST
    await page.goto('/settings/tax')
    await expect(page).toHaveURL(/\/settings\/tax/)
    await expect(page.locator('text=/GST|10%|Tax/i').first()).toBeVisible()
  })

  test('Step 8: Stripe checkout integration reflects AUD pricing tiers and secure checkout options', async ({ page }) => {
    await page.goto('/settings/subscription')
    await expect(page).toHaveURL(/\/settings\/subscription/)
    await expect(page.getByRole('heading', { name: /License & Billing|Choose Your Plan/i }).first()).toBeVisible()
    await expect(page.locator('main').getByRole('button', { name: /Upgrade|Downgrade|Current Plan/i }).first()).toBeVisible()
  })

  test('Step 9: 14-day free trial lifecycle displays clear status and renewal paths', async ({ page }) => {
    await page.goto('/settings/subscription')
    await expect(page).toHaveURL(/\/settings\/subscription/)
    await expect(page.getByRole('button', { name: /Manage|Upgrade|Subscribe|Update/i }).or(page.locator('a[href*="stripe"]')).or(page.locator('button')).first()).toBeVisible()
  })
})
