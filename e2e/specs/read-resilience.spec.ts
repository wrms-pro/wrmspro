import { expect, test } from '@playwright/test'

test.describe('Read Resilience, Error Taxonomy, 401 Refresh & Offline Sync', () => {
  test('never renders "Something went wrong saving that" on read routes', async ({ page }) => {
    for (const target of ['/work-orders', '/vehicles/cmxn8u19v00001kjn7nxioyp5']) {
      await page.goto(target)
      const bodyText = await page.locator('body').innerText()
      expect(bodyText).not.toMatch(/something went wrong saving that/i)
    }
  })

  test('retries transient 500 reads with exponential backoff via client fetch wrapper', async ({
    page,
  }) => {
    let attempts = 0
    await page.route('**/api/work-orders', async (route) => {
      attempts++
      if (attempts < 3) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Temporary failure', errorClass: 'READ_FAILED' }),
        })
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: [] }),
      })
    })

    await page.goto('/work-orders')
    const status = await page.evaluate(async () => {
      const res = await window.fetch('/api/work-orders')
      return res.status
    })

    expect(attempts).toBe(3)
    expect(status).toBe(200)
  })

  test('401 on client read attempts silent refresh once then redirects to login with returnTo', async ({
    page,
  }) => {
    let refreshCalls = 0
    await page.route('**/api/public/auth/get-session', async (route) => {
      refreshCalls++
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ user: null }),
      })
    })
    await page.route('**/api/work-orders', async (route) => {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Unauthorized', errorClass: 'AUTH_EXPIRED' }),
      })
    })

    await page.goto('/work-orders')
    await page.evaluate(() => {
      void window.fetch('/api/work-orders')
    })

    await page.waitForURL(/\/auth\/sign-in/, { timeout: 10_000 })
    expect(refreshCalls).toBe(1)
  })

  test('offline write queues mutation non-blocking and renders pending sync badge', async ({
    page,
    context,
  }) => {
    await page.goto('/vehicles/cmxn8u19v00001kjn7nxioyp5')
    await context.setOffline(true)

    const result = await page.evaluate(async () => {
      const res = await window.fetch('/api/protected/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: 'Offline test', message: 'Queued while offline' }),
      })
      return { status: res.status, body: await res.json() }
    })

    expect(result.status).toBe(202)
    expect(result.body.pendingSync).toBe(true)
    await expect(page.getByTestId('pending-sync-badge')).toContainText('pending sync (1)')

    await context.setOffline(false)
  })
})
