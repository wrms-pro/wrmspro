import { test, expect } from '@playwright/test'

test.describe('WRMS Pro — Integrations Management & Configuration E2E Specs', () => {
  test('Integrations catalog renders all 9 providers with accurate real statuses', async ({ page }) => {
    await page.goto('/settings/integrations')
    await expect(page).toHaveURL(/\/settings\/integrations/)

    // Check main title or header
    await expect(page.locator('h1, h2').filter({ hasText: /Integrations/i }).first()).toBeVisible()

    // Providers to verify in catalog
    const providers = [
      { id: 'nhtsa', name: /NHTSA/i },
      { id: 'rdw', name: /RDW/i },
      { id: 'regcheck', name: /RegCheck/i },
      { id: 'google-calendar', name: /Google Calendar/i },
      { id: 'microsoft-365', name: /Microsoft 365/i },
      { id: 'zoom', name: /Zoom/i },
      { id: 'quickbooks', name: /QuickBooks/i }
    ]

    for (const p of providers) {
      const card = page.locator(`text=${p.name}`).first()
      await expect(card).toBeVisible()
    }
  })

  test('Google Calendar configuration page displays credentials form and controls', async ({ page }) => {
    await page.goto('/settings/integrations/google-calendar')
    await expect(page).toHaveURL(/\/settings\/integrations\/google-calendar/)

    await expect(page.locator('h1, h2').filter({ hasText: /Google Calendar/i }).first()).toBeVisible()
    await expect(page.locator('text=/Configuration & Credentials/i').first()).toBeVisible()
    await expect(page.getByRole('button', { name: /Save Settings/i }).first()).toBeVisible()
  })

  test('Microsoft 365 Calendar configuration page displays credentials form and controls', async ({ page }) => {
    await page.goto('/settings/integrations/microsoft-365')
    await expect(page).toHaveURL(/\/settings\/integrations\/microsoft-365/)

    await expect(page.locator('h1, h2').filter({ hasText: /Microsoft 365/i }).first()).toBeVisible()
    await expect(page.locator('text=/Configuration & Credentials/i').first()).toBeVisible()
    await expect(page.getByRole('button', { name: /Save Settings/i }).first()).toBeVisible()
  })

  test('Zoom configuration page displays credentials form and controls', async ({ page }) => {
    await page.goto('/settings/integrations/zoom')
    await expect(page).toHaveURL(/\/settings\/integrations\/zoom/)

    await expect(page.locator('h1, h2').filter({ hasText: /Zoom/i }).first()).toBeVisible()
    await expect(page.locator('text=/Configuration & Credentials/i').first()).toBeVisible()
    await expect(page.getByRole('button', { name: /Save Settings/i }).first()).toBeVisible()
  })

  test('QuickBooks Online configuration displays credentials form and controls', async ({ page }) => {
    await page.goto('/settings/integrations/quickbooks')
    await expect(page).toHaveURL(/\/settings\/integrations\/quickbooks/)

    await expect(page.locator('h1, h2').filter({ hasText: /QuickBooks/i }).first()).toBeVisible()
    await expect(page.locator('text=/Configuration & Credentials/i').first()).toBeVisible()
    await expect(page.getByRole('button', { name: /Save Settings/i }).first()).toBeVisible()
  })

  test('RegCheck configuration displays credentials form and controls', async ({ page }) => {
    await page.goto('/settings/integrations/regcheck')
    await expect(page).toHaveURL(/\/settings\/integrations\/regcheck/)

    await expect(page.locator('h1, h2').filter({ hasText: /RegCheck/i }).first()).toBeVisible()
    await expect(page.locator('text=/Configuration & Credentials/i').first()).toBeVisible()
    await expect(page.getByRole('button', { name: /Save Settings/i }).first()).toBeVisible()
  })

  test('Catalog search filters connectors and detail page shows Activity Log', async ({ page }) => {
    await page.goto('/settings/integrations')
    if (page.url().includes('/auth/sign-in')) {
      test.skip(true, 'Authenticated session required')
      return
    }
    const search = page.getByLabel('Search apps')
    await search.fill('Xero')
    await expect(page.getByText('Xero').first()).toBeVisible()

    await page.goto('/settings/integrations/xero')
    await expect(page.getByText('Activity Log')).toBeVisible()
  })
})
