'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import {
  DemoReadOnlyContext,
  type DemoReadOnlyContextValue,
  DEMO_ORG_ID,
  DEMO_USER_EMAIL,
  DEMO_UPGRADE_EVENT,
} from '@/hooks/use-demo-readonly'
import { useSession } from '@/lib/auth-client'
import { DemoUpgradeModal } from '@/components/demo-upgrade-modal'
import { toast } from 'sonner'
import { RESILIENT_BYPASS_HEADER, resilientFetch } from '@/lib/resilient-fetch'

export function DemoReadOnlyProvider({ children }: { children: React.ReactNode }) {
  const { data: session } = useSession()
  const [showUpgradeModal, setShowUpgradeModal] = useState(false)
  const [hasDemoCookie, setHasDemoCookie] = useState(false)

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setHasDemoCookie(document.cookie.includes('wrms_demo_active=true'))
    }
  }, [])

  const isDemo = Boolean(
    hasDemoCookie ||
      session?.user?.email === DEMO_USER_EMAIL ||
      (session as { session?: { activeOrganizationId?: string } } | null)?.session
        ?.activeOrganizationId === DEMO_ORG_ID
  )

  const openUpgradeModal = useCallback(() => {
    setShowUpgradeModal(true)
  }, [])

  const closeUpgradeModal = useCallback(() => {
    setShowUpgradeModal(false)
  }, [])

  const triggerUpgradePrompt = useCallback((reason?: string) => {
    setShowUpgradeModal(true)
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(DEMO_UPGRADE_EVENT, {
          detail: { reason },
        })
      )
    }
  }, [])

  const guardAction = useCallback(
    async <T,>(
      action: () => T | Promise<T>,
      options?: { title?: string; message?: string }
    ): Promise<T | undefined> => {
      if (isDemo) {
        setShowUpgradeModal(true)
        toast.info(options?.title || 'The live demo is read-only', {
          description:
            options?.message ||
            'Start your 14-day free trial on wrmspro.com.au to create and edit data.',
          action: {
            label: 'Start Free Trial',
            onClick: () => {
              window.location.href = '/auth/sign-up'
            },
          },
        })
        return undefined
      }
      return await action()
    },
    [isDemo]
  )

  const handleActionResult = useCallback(
    (result: { success?: boolean; error?: string; code?: string } | null | undefined): boolean => {
      if (
        result?.code === 'DEMO_READ_ONLY' ||
        (typeof result?.error === 'string' &&
          result.error.toLowerCase().includes('live demo is read-only'))
      ) {
        setShowUpgradeModal(true)
        toast.info('The live demo is read-only', {
          description:
            result?.error ||
            'Start your 14-day free trial on wrmspro.com.au to create and edit data.',
          action: {
            label: 'Start Free Trial',
            onClick: () => {
              window.location.href = '/auth/sign-up'
            },
          },
        })
        return true
      }
      return false
    },
    []
  )

  // Listen for the custom demo upgrade event
  useEffect(() => {
    if (typeof window === 'undefined') return
    const handleEvent = () => {
      setShowUpgradeModal(true)
    }
    window.addEventListener(DEMO_UPGRADE_EVENT, handleEvent)
    return () => {
      window.removeEventListener(DEMO_UPGRADE_EVENT, handleEvent)
    }
  }, [])

  // Transparently wrap client API calls with X-Request-Id correlation,
  // 401 silent refresh/retry, GET 5xx backoff, offline queueing, and 403 DEMO_READ_ONLY UX.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const originalFetch = window.fetch
    window.fetch = async (input, init) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      const reqHeaders = new Headers(
        init?.headers ??
          (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined)
      )
      const isApiCall =
        (url.startsWith('/api/') || url.startsWith(`${window.location.origin}/api/`)) &&
        !url.includes('/api/public/auth/') &&
        reqHeaders.get(RESILIENT_BYPASS_HEADER) !== '1'

      const response = isApiCall
        ? await resilientFetch(input, init, { fetchImpl: originalFetch })
        : await originalFetch(input, init)

      if (response.status === 403) {
        try {
          const clone = response.clone()
          const data = await clone.json()
          if (data?.error === 'DEMO_READ_ONLY') {
            setShowUpgradeModal(true)
            toast.info('The live demo is read-only', {
              description:
                data.message ||
                'Start your 14-day free trial on wrmspro.com.au to create and edit data.',
              action: {
                label: 'Start Free Trial',
                onClick: () => {
                  window.location.href = '/auth/sign-up'
                },
              },
            })
          }
        } catch {
          // ignore non-json error responses
        }
      }
      return response
    }
    return () => {
      window.fetch = originalFetch
    }
  }, [])

  const contextValue: DemoReadOnlyContextValue = useMemo(
    () => ({
      isDemo,
      showUpgradeModal,
      setShowUpgradeModal,
      openUpgradeModal,
      closeUpgradeModal,
      triggerUpgradePrompt,
      guardAction,
      handleActionResult,
    }),
    [
      isDemo,
      showUpgradeModal,
      openUpgradeModal,
      closeUpgradeModal,
      triggerUpgradePrompt,
      guardAction,
      handleActionResult,
    ]
  )

  return (
    <DemoReadOnlyContext.Provider value={contextValue}>
      {children}
      <DemoUpgradeModal open={showUpgradeModal} onOpenChange={setShowUpgradeModal} />
    </DemoReadOnlyContext.Provider>
  )
}
