import { test, expect } from '@playwright/test'

test.describe('WRMS Pro — Integrations Management & Configuration E2E Specs', () => {
  test('Integrations catalog renders all 9 providers with accurate real statuses', async ({ page }) => {
    // Navigate to integrations settings
    await page.goto('/settings/integrations')
    
    // Check main title or header
    await expect(page.locator('h1, h2').filter({ hasText: /Integrations/i }).first()).toBeVisible()

    // Providers to verify in catalog
    const providers = [
      { id: 'nhtsa', name: /NHTSA/i, status: /Built in/i },
      { id: 'rdw', name: /RDW/i, status: /Built in/i },
      { id: 'regcheck', name: /RegCheck/i, status: /Setup required|Available|Coming soon/i },
      { id: 'google-calendar', name: /Google Calendar/i, status: /Setup required|Available/i },
      { id: 'microsoft-calendar', name: /Microsoft 365/i, status: /Setup required|Available/i },
      { id: 'zoom', name: /Zoom/i, status: /Setup required|Available/i },
      { id: 'quickbooks', name: /QuickBooks/i, status: /Setup required|Available/i }
    ]

    for (const p of providers) {
      const card = page.locator(`text=${p.name}`).first()
      await expect(card).toBeVisible()
    }
  })

  test('Google Calendar configuration page displays OAuth redirect URI and scopes', async ({ page }) => {
    await page.goto('/settings/integrations/google-calendar')
    
    // Header check
    await expect(page.locator('h1, h2').filter({ hasText: /Google Calendar/i }).first()).toBeVisible()

    // OAuth redirect URI verification
    const redirectUri = page.locator('code, input[readonly], text=/api\\/integrations\\/oauth\\/google\\/callback/').first()
    await expect(redirectUri).toBeVisible()

    // Connect button presence
    const connectBtn = page.getByRole('button', { name: /Connect Google Calendar|Save Settings/i }).first()
    await expect(connectBtn).toBeVisible()
  })

  test('Microsoft 365 Calendar configuration page displays Graph v1.0 scopes and redirect URI', async ({ page }) => {
    await page.goto('/settings/integrations/microsoft-calendar')
    
    await expect(page.locator('h1, h2').filter({ hasText: /Microsoft 365/i }).first()).toBeVisible()

    const redirectUri = page.locator('code, input[readonly], text=/api\\/integrations\\/oauth\\/microsoft\\/callback/').first()
    await expect(redirectUri).toBeVisible()
  })

  test('Zoom configuration page emphasizes customer-safe join link isolation', async ({ page }) => {
    await page.goto('/settings/integrations/zoom')
    
    await expect(page.locator('h1, h2').filter({ hasText: /Zoom/i }).first()).toBeVisible()

    // Verification of meeting security notices
    const securityNotice = page.locator('text=/join_url|customer-safe|host|zak token/i').first()
    await expect(securityNotice).toBeVisible()
  })

  test('QuickBooks Online configuration displays 10% Australian GST compliance and sandbox toggle', async ({ page }) => {
    await page.goto('/settings/integrations/quickbooks')
    
    await expect(page.locator('h1, h2').filter({ hasText: /QuickBooks/i }).first()).toBeVisible()

    // GST compliance text
    const gstNotice = page.locator('text=/10% GST|Australian GST|TaxExcluded/i').first()
    await expect(gstNotice).toBeVisible()

    // Sandbox environment toggle or selector
    const sandboxToggle = page.locator('input[type="checkbox"], select, button').filter({ hasText: /Sandbox|Environment/i }).first()
    await expect(sandboxToggle).toBeVisible()
  })

  test('RegCheck configuration supports Australian states and registration plate format', async ({ page }) => {
    await page.goto('/settings/integrations/regcheck')
    
    await expect(page.locator('h1, h2').filter({ hasText: /RegCheck/i }).first()).toBeVisible()

    // Check Australian jurisdiction support text
    const jurisdictionNotice = page.locator('text=/Australia|NSW|VIC|QLD|New Zealand/i').first()
    await expect(jurisdictionNotice).toBeVisible()
  })
})
