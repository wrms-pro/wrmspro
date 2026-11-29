import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import React from 'react'
import { useDemoReadOnly, DEMO_ORG_ID, DEMO_USER_EMAIL } from '@/hooks/use-demo-readonly'
import { DemoReadOnlyProvider } from '@/components/demo-readonly-provider'

const mockPush = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn(), refresh: vi.fn() }),
}))

const mockUseSession = vi.fn()
vi.mock('@/lib/auth-client', () => ({
  useSession: () => mockUseSession(),
}))

const mockToast = {
  info: vi.fn(),
  error: vi.fn(),
}
vi.mock('sonner', () => ({
  toast: {
    info: (...args: unknown[]) => mockToast.info(...args),
    error: (...args: unknown[]) => mockToast.error(...args),
  },
}))

describe('useDemoReadOnly hook', () => {
  const originalCookie = document.cookie

  beforeEach(() => {
    vi.clearAllMocks()
    document.cookie = ''
    mockUseSession.mockReturnValue({ data: null, isPending: false })
  })

  afterEach(() => {
    document.cookie = originalCookie
  })

  it('detects non-demo user as normal writable user', async () => {
    mockUseSession.mockReturnValue({
      data: {
        user: { email: 'workshop-owner@autocare.com.au' },
        session: { activeOrganizationId: 'org_real_customer_123' },
      },
      isPending: false,
    })

    const { result } = renderHook(() => useDemoReadOnly())
    expect(result.current.isDemo).toBe(false)

    // Mutation executes normally
    const mutateAction = vi.fn().mockResolvedValue({ id: 'rec_1' })
    let res: unknown
    await act(async () => {
      res = await result.current.guardAction(mutateAction)
    })

    expect(mutateAction).toHaveBeenCalledTimes(1)
    expect(res).toEqual({ id: 'rec_1' })
    expect(result.current.showUpgradeModal).toBe(false)
  })

  it('detects demo user via email', async () => {
    mockUseSession.mockReturnValue({
      data: {
        user: { email: DEMO_USER_EMAIL },
        session: { activeOrganizationId: DEMO_ORG_ID },
      },
      isPending: false,
    })

    const { result } = renderHook(() => useDemoReadOnly())
    expect(result.current.isDemo).toBe(true)

    // Guard blocks mutation
    const mutateAction = vi.fn().mockResolvedValue({ id: 'rec_1' })
    let res: unknown
    await act(async () => {
      res = await result.current.guardAction(mutateAction)
    })

    expect(mutateAction).not.toHaveBeenCalled()
    expect(res).toBeUndefined()
    expect(result.current.showUpgradeModal).toBe(true)
    expect(mockToast.info).toHaveBeenCalledWith(
      'The live demo is read-only',
      expect.objectContaining({
        description: expect.stringContaining('14-day free trial'),
      })
    )
  })

  it('detects demo user via organization ID', async () => {
    mockUseSession.mockReturnValue({
      data: {
        user: { email: 'visitor@somedomain.com' },
        session: { activeOrganizationId: DEMO_ORG_ID },
      },
      isPending: false,
    })

    const { result } = renderHook(() => useDemoReadOnly())
    expect(result.current.isDemo).toBe(true)
  })

  it('detects demo user via wrms_demo_active cookie', async () => {
    document.cookie = 'wrms_demo_active=true; path=/'

    const { result } = renderHook(() => useDemoReadOnly())
    expect(result.current.isDemo).toBe(true)
  })

  it('handles DEMO_READ_ONLY action result and prompts upgrade', () => {
    const { result } = renderHook(() => useDemoReadOnly())

    let handled = false
    act(() => {
      handled = result.current.handleActionResult({
        success: false,
        code: 'DEMO_READ_ONLY',
        error:
          'The live demo is read-only. Start your 14-day free trial on wrmspro.com.au to create and edit data.',
      })
    })

    expect(handled).toBe(true)
    expect(result.current.showUpgradeModal).toBe(true)
    expect(mockToast.info).toHaveBeenCalled()
  })

  it('ignores successful or unrelated action errors in handleActionResult', () => {
    const { result } = renderHook(() => useDemoReadOnly())

    let handledSuccess = false
    act(() => {
      handledSuccess = result.current.handleActionResult({ success: true })
    })
    expect(handledSuccess).toBe(false)

    let handledOtherError = false
    act(() => {
      handledOtherError = result.current.handleActionResult({
        success: false,
        code: 'VALIDATION_ERROR',
        error: 'Invalid phone number format',
      })
    })
    expect(handledOtherError).toBe(false)
  })

  it('works seamlessly inside DemoReadOnlyProvider', async () => {
    mockUseSession.mockReturnValue({
      data: {
        user: { email: DEMO_USER_EMAIL },
      },
      isPending: false,
    })

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <DemoReadOnlyProvider>{children}</DemoReadOnlyProvider>
    )

    const { result } = renderHook(() => useDemoReadOnly(), { wrapper })
    expect(result.current.isDemo).toBe(true)

    act(() => {
      result.current.openUpgradeModal()
    })
    expect(result.current.showUpgradeModal).toBe(true)

    act(() => {
      result.current.closeUpgradeModal()
    })
    expect(result.current.showUpgradeModal).toBe(false)
  })
})
