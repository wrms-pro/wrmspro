import { expect, test } from '@playwright/test'

test.describe('Team Board-Only Technicians (On the board only)', () => {
  test('unauthenticated requests to team settings redirect cleanly to sign-in', async ({ page }) => {
    await page.goto('/settings/team')
    await page.waitForURL(/\/auth\/sign-in/, { timeout: 10_000 })
    expect(page.url()).toContain('/auth/sign-in')
  })

  test('renders On the board only section and Give them the app flow when signed in', async ({
    page,
  }) => {
    await page.goto('/settings/team')
    if (page.url().includes('/auth/sign-in')) {
      test.skip(true, 'Authenticated owner/admin session required for team settings UI test')
      return
    }

    await expect(page.getByText('On the board only')).toBeVisible()
    await expect(page.getByText('No account').first()).toBeVisible()
    await expect(page.getByRole('button', { name: /Add to board/i })).toBeVisible()
  })
})
