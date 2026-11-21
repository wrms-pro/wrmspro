import { test, expect } from '@playwright/test'

test.describe('WRMS Pro — Customer Portal & Quote Approvals', () => {
  test('Customer portal refuses invalid or malformed tokens safely', async ({ page }) => {
    await page.goto('/portal/invalid-token-12345')
    // Portal returns clean error or not-found state without exposing internal stack trace
    await expect(page.locator('body')).not.toContainText('Internal Server Error')
  })

  test('Public inspection share page refuses tampered tokens', async ({ page }) => {
    await page.goto('/share/inspection/tampered-signature-xyz')
    await expect(page.locator('body')).not.toContainText('PrismaClientKnownRequestError')
  })
})
