import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const refreshSpy = vi.fn()
const searchParams = new URLSearchParams('status=active')

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: refreshSpy }),
  usePathname: () => '/work-orders',
  useSearchParams: () => searchParams,
}))

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}))

import { ConnectionStatus } from '@/components/connection-status'
import { ReadErrorFallback } from '@/components/read-error-fallback'
import { OFFLINE_QUEUE_STORAGE_KEY, enqueueOfflineMutation } from '@/lib/offline-queue'

describe('ReadErrorFallback & ConnectionStatus components', () => {
  it('replaces any accidental saving wording on READ_FAILED with honest loading copy and Try again CTA', () => {
    render(
      <ReadErrorFallback
        message="Something went wrong saving that. Quote WR-ARQ3KZ if you contact support."
        errorClass="READ_FAILED"
        reference="WR-ARQ3KZ"
      />
    )

    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain('Something went wrong loading that.')
    expect(alert.textContent).toContain('WR-ARQ3KZ')
    expect(alert.textContent?.toLowerCase()).not.toContain('saving')
    expect(screen.getByRole('button', { name: /try again/i })).toBeTruthy()
  })

  it('displays non-blocking pending sync badge when offline mutations are queued', () => {
    window.localStorage.removeItem(OFFLINE_QUEUE_STORAGE_KEY)
    enqueueOfflineMutation({
      idempotencyKey: 'idem-ui-1',
      requestId: 'WR-UI2345',
      url: '/api/protected/support',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })

    render(<ConnectionStatus />)
    const badge = screen.getByTestId('pending-sync-badge')
    expect(badge.textContent).toContain('pending sync (1)')
  })
})
